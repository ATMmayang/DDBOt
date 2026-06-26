import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getAppId, getSocketURL } from '@/components/shared';
import './analysis-tool.scss';

type ContractFilter = 'EVEN_ODD' | 'OVER_UNDER' | 'MATCHES_DIFFERS' | 'RISE_FALL';

const CONTRACT_TYPES: { id: ContractFilter; label: string; icon: string; color: string }[] = [
    { id: 'EVEN_ODD',        label: 'Even / Odd',     icon: '◑', color: 'cyan'   },
    { id: 'OVER_UNDER',      label: 'Over / Under',    icon: '⬆', color: 'green'  },
    { id: 'MATCHES_DIFFERS', label: 'Match / Differ',  icon: '◎', color: 'gold'   },
    { id: 'RISE_FALL',       label: 'Rise / Fall',     icon: '▲', color: 'violet' },
];

const MARKETS = [
    { symbol: 'R_10',    name: 'Volatility 10',       type: 'Standard', vol: '10%'  },
    { symbol: 'R_25',    name: 'Volatility 25',       type: 'Standard', vol: '25%'  },
    { symbol: 'R_50',    name: 'Volatility 50',       type: 'Standard', vol: '50%'  },
    { symbol: 'R_75',    name: 'Volatility 75',       type: 'Standard', vol: '75%'  },
    { symbol: 'R_100',   name: 'Volatility 100',      type: 'Standard', vol: '100%' },
    { symbol: '1HZ10V',  name: 'Volatility 10 (1s)',  type: '1s Tick',  vol: '10%'  },
    { symbol: '1HZ25V',  name: 'Volatility 25 (1s)',  type: '1s Tick',  vol: '25%'  },
    { symbol: '1HZ50V',  name: 'Volatility 50 (1s)',  type: '1s Tick',  vol: '50%'  },
    { symbol: '1HZ75V',  name: 'Volatility 75 (1s)',  type: '1s Tick',  vol: '75%'  },
    { symbol: '1HZ100V', name: 'Volatility 100 (1s)', type: '1s Tick',  vol: '100%' },
];

const TICK_OPTIONS = [50, 100, 200, 500];
const SIGNAL_REFRESH = 30;

function getLastDigit(price: number): number {
    const s = price.toFixed(10);
    for (let i = s.length - 1; i >= 0; i--) {
        if (s[i] >= '0' && s[i] <= '9') return parseInt(s[i]);
    }
    return 0;
}

function calcRSI(prices: number[], period = 14): number {
    if (prices.length < period + 1) return 50;
    let g = 0, l = 0;
    for (let i = prices.length - period; i < prices.length; i++) {
        const d = prices[i] - prices[i - 1];
        if (d >= 0) g += d; else l -= d;
    }
    const ag = g / period, al = l / period;
    if (al === 0) return 100;
    return parseFloat((100 - 100 / (1 + ag / al)).toFixed(1));
}

function calcEMA(prices: number[], period: number): number {
    if (prices.length === 0) return 0;
    const k = 2 / (period + 1);
    let ema = prices[0];
    for (let i = 1; i < prices.length; i++) ema = prices[i] * k + ema * (1 - k);
    return ema;
}

function calcStreak(digits: number[]): { type: 'EVEN' | 'ODD'; count: number } {
    if (digits.length === 0) return { type: 'EVEN', count: 0 };
    const last = digits[digits.length - 1];
    const type = last % 2 === 0 ? 'EVEN' : 'ODD';
    let count = 1;
    for (let i = digits.length - 2; i >= 0; i--) {
        if ((digits[i] % 2 === 0 ? 'EVEN' : 'ODD') === type) count++; else break;
    }
    return { type, count };
}

function detectOUStreak(digits: number[], barrier: number): { type: 'OVER' | 'UNDER'; count: number } {
    if (digits.length === 0) return { type: 'OVER', count: 0 };
    const last = digits[digits.length - 1];
    const type = last > barrier ? 'OVER' : 'UNDER';
    let count = 1;
    for (let i = digits.length - 2; i >= 0; i--) {
        const t = digits[i] > barrier ? 'OVER' : 'UNDER';
        if (t === type) count++; else break;
    }
    return { type, count };
}

interface AllAnalysis {
    digitStats: { digit: number; count: number; pct: number }[];
    sorted: { digit: number; count: number; pct: number }[];
    evenCount: number; oddCount: number; evenPct: number; oddPct: number;
    eoStreak: { type: 'EVEN' | 'ODD'; count: number };
    eoConfidence: number;
    ouRows: { t: number; ov: number; ovPct: number; un: number; unPct: number }[];
    bestOU: { type: 'OVER' | 'UNDER'; barrier: number; pct: number; confidence: number };
    ouStreak: { type: 'OVER' | 'UNDER'; count: number };
    bestMatch: { digit: number; count: number; pct: number; confidence: number };
    bestDiffer: { digit: number; count: number; pct: number; confidence: number };
    rsi: number;
    rsiZone: 'oversold' | 'overbought' | 'neutral';
    trend: number;
    rfConfidence: number;
    rfRecommendation: 'RISE' | 'FALL';
    rfLabel: string;
    signals: { id: ContractFilter; label: string; sublabel: string; confidence: number; color: string; icon: string }[];
}

function computeAll(digits: number[], prices: number[], n: number): AllAnalysis {
    const ds = digits.slice(-n);
    const ps = prices.slice(-n);
    const total = ds.length;

    const freq = new Array(10).fill(0);
    ds.forEach(d => freq[d]++);
    const digitStats = freq.map((count, digit) => ({
        digit, count, pct: total > 0 ? parseFloat(((count / total) * 100).toFixed(1)) : 0,
    }));
    const sorted = [...digitStats].sort((a, b) => b.count - a.count);

    const evenCount = ds.filter(d => d % 2 === 0).length;
    const oddCount  = total - evenCount;
    const evenPct   = total > 0 ? parseFloat(((evenCount / total) * 100).toFixed(1)) : 50;
    const oddPct    = parseFloat((100 - evenPct).toFixed(1));
    const eoStreak  = calcStreak(ds);
    const dominant  = Math.max(evenCount, oddCount);
    const eoConfidence = Math.min(97, Math.round(50 + (dominant / (total || 1) - 0.5) * 200));

    const ouRows = Array.from({ length: 10 }, (_, t) => {
        const ov = ds.filter(d => d > t).length;
        const un = ds.filter(d => d < t).length;
        return { t, ov, ovPct: total > 0 ? parseFloat(((ov / total) * 100).toFixed(1)) : 0, un, unPct: total > 0 ? parseFloat(((un / total) * 100).toFixed(1)) : 0 };
    });

    let bestOU: AllAnalysis['bestOU'] = { type: 'OVER', barrier: 4, pct: 50, confidence: 50 };
    for (const row of ouRows) {
        const base = ((9 - row.t) / 10) * 100;
        const exc  = row.ovPct - base;
        if (exc > 0) { const c = Math.min(97, Math.round(50 + exc * 2)); if (c > bestOU.confidence) bestOU = { type: 'OVER', barrier: row.t, pct: row.ovPct, confidence: c }; }
        const uBase = (row.t / 10) * 100;
        const uExc  = row.unPct - uBase;
        if (uExc > 0) { const c = Math.min(97, Math.round(50 + uExc * 2)); if (c > bestOU.confidence) bestOU = { type: 'UNDER', barrier: row.t, pct: row.unPct, confidence: c }; }
    }
    const ouStreak = detectOUStreak(ds, bestOU.barrier);

    const expected   = total / 10;
    const bestMatch  = sorted[0];
    const bestDifferStat = [...digitStats].sort((a, b) => a.count - b.count)[0];
    const matchConf  = Math.min(97, Math.round(50 + ((bestMatch.count  - expected) / (expected || 1)) * 50));
    const differConf = Math.min(97, Math.round(50 + ((expected - bestDifferStat.count) / (expected || 1)) * 50));

    const rsi = calcRSI(ps);
    const ema5  = ps.length >= 5  ? calcEMA(ps.slice(-15), 5)  : (ps[ps.length - 1] ?? 0);
    const ema20 = ps.length >= 20 ? calcEMA(ps.slice(-25), 20) : (ps[ps.length - 1] ?? 0);
    const trend = ema20 !== 0 ? ((ema5 - ema20) / ema20) * 100 : 0;
    const p     = ps;
    const momentum  = p.length >= 6 ? ((p[p.length - 1] - p[p.length - 6]) / (p[p.length - 6] || 1)) * 100 : 0;
    const last6 = p.slice(-6);
    const consecutive = last6.filter((v, i) => i > 0 && v > last6[i - 1]).length;
    let riseScore = 0, fallScore = 0;
    if (rsi < 30) riseScore += 3; else if (rsi < 40) riseScore += 2; else if (rsi < 48) riseScore += 1;
    else if (rsi > 70) fallScore += 3; else if (rsi > 60) fallScore += 2; else if (rsi > 52) fallScore += 1;
    if (trend >  0.015) riseScore += 3; else if (trend >  0.005) riseScore += 2; else if (trend > 0) riseScore += 1;
    else if (trend < -0.015) fallScore += 3; else if (trend < -0.005) fallScore += 2; else fallScore += 1;
    if (momentum >  0.008) riseScore += 2; else if (momentum > 0.003) riseScore += 1;
    else if (momentum < -0.008) fallScore += 2; else if (momentum < -0.003) fallScore += 1;
    if (consecutive >= 4) riseScore += 2; else if (consecutive <= 1) fallScore += 2;
    else if (consecutive >= 3) riseScore += 1;
    const rfTotal  = riseScore + fallScore || 1;
    const isRise   = riseScore >= fallScore;
    const rfConf   = Math.min(95, Math.round(50 + (Math.max(riseScore, fallScore) / rfTotal) * 45));
    const rsiZone: AllAnalysis['rsiZone'] = rsi < 35 ? 'oversold' : rsi > 65 ? 'overbought' : 'neutral';

    const signals: AllAnalysis['signals'] = [
        { id: 'EVEN_ODD',        label: evenCount >= oddCount ? 'EVEN' : 'ODD',              sublabel: `${evenPct}% Even · ${oddPct}% Odd`,         confidence: eoConfidence, color: 'cyan',   icon: '◑' },
        { id: 'OVER_UNDER',      label: `${bestOU.type} ${bestOU.barrier}`,                   sublabel: `${bestOU.pct}% win rate`,                    confidence: bestOU.confidence, color: 'green', icon: '⬆' },
        { id: 'MATCHES_DIFFERS', label: matchConf >= differConf ? `Match ${bestMatch.digit}` : `Differ ${bestDifferStat.digit}`, sublabel: matchConf >= differConf ? `${bestMatch.count}× in ${total} ticks` : `Only ${bestDifferStat.count}× in ${total}`, confidence: Math.max(matchConf, differConf), color: 'gold', icon: '◎' },
        { id: 'RISE_FALL',       label: isRise ? 'RISE' : 'FALL',                            sublabel: rsiZone === 'oversold' ? `RSI ${rsi} — oversold` : rsiZone === 'overbought' ? `RSI ${rsi} — overbought` : `RSI ${rsi}`, confidence: rfConf, color: 'violet', icon: '▲' },
    ];

    return {
        digitStats, sorted, evenCount, oddCount, evenPct, oddPct, eoStreak, eoConfidence,
        ouRows, bestOU, ouStreak,
        bestMatch: { digit: bestMatch.digit, count: bestMatch.count, pct: bestMatch.pct, confidence: matchConf },
        bestDiffer: { digit: bestDifferStat.digit, count: bestDifferStat.count, pct: bestDifferStat.pct, confidence: differConf },
        rsi, rsiZone, trend, rfConfidence: rfConf, rfRecommendation: isRise ? 'RISE' : 'FALL', rfLabel: isRise ? '▲ Rise' : '▼ Fall', signals,
    };
}

const AnalysisTool: React.FC = () => {
    const [market,       setMarket]       = useState(MARKETS[4]);
    const [tickCount,    setTickCount]    = useState(100);
    const [contractType, setContractType] = useState<ContractFilter>('EVEN_ODD');
    const [digits,       setDigits]       = useState<number[]>([]);
    const [prices,       setPrices]       = useState<number[]>([]);
    const [lastPrice,    setLastPrice]    = useState<number | null>(null);
    const [connected,    setConnected]    = useState(false);
    const [loading,      setLoading]      = useState(false);
    const [totalTicks,   setTotalTicks]   = useState(0);
    const [countdown,    setCountdown]    = useState(SIGNAL_REFRESH);
    const [signalFlash,  setSignalFlash]  = useState(false);

    const wsRef      = useRef<WebSocket | null>(null);
    const digitsRef  = useRef<number[]>([]);
    const pricesRef  = useRef<number[]>([]);
    const cdRef      = useRef<ReturnType<typeof setInterval> | null>(null);

    const analysis = digits.length > 4 ? computeAll(digits, prices, tickCount) : null;

    const resetCountdown = useCallback(() => {
        setCountdown(SIGNAL_REFRESH);
        if (cdRef.current) clearInterval(cdRef.current);
        cdRef.current = setInterval(() => {
            setCountdown(c => {
                if (c <= 1) {
                    setSignalFlash(true);
                    setTimeout(() => setSignalFlash(false), 800);
                    return SIGNAL_REFRESH;
                }
                return c - 1;
            });
        }, 1000);
    }, []);

    const connect = useCallback((sym: string) => {
        wsRef.current?.close();
        digitsRef.current = [];
        pricesRef.current = [];
        setDigits([]);
        setPrices([]);
        setLastPrice(null);
        setConnected(false);
        setLoading(true);
        setTotalTicks(0);

        const ws = new WebSocket(`wss://${getSocketURL()}/websockets/v3?app_id=${getAppId()}`);
        wsRef.current = ws;

        ws.onopen = () => {
            ws.send(JSON.stringify({ ticks_history: sym, count: 500, end: 'latest', style: 'ticks', subscribe: 1, req_id: 1 }));
        };
        ws.onmessage = (evt) => {
            try {
                const d = JSON.parse(evt.data);
                if (d.msg_type === 'history') {
                    const ps = (d.history?.prices ?? []).map(Number);
                    const ds = ps.map(getLastDigit);
                    pricesRef.current = ps.slice(-500);
                    digitsRef.current = ds.slice(-500);
                    setPrices([...pricesRef.current]);
                    setDigits([...digitsRef.current]);
                    setLastPrice(ps[ps.length - 1] ?? null);
                    setConnected(true);
                    setLoading(false);
                    resetCountdown();
                } else if (d.msg_type === 'tick' && d.tick?.quote != null) {
                    const price = Number(d.tick.quote);
                    const digit = getLastDigit(price);
                    pricesRef.current = [...pricesRef.current, price].slice(-500);
                    digitsRef.current = [...digitsRef.current, digit].slice(-500);
                    setPrices([...pricesRef.current]);
                    setDigits([...digitsRef.current]);
                    setLastPrice(price);
                    setTotalTicks(t => t + 1);
                }
            } catch { /**/ }
        };
        ws.onerror  = () => { setLoading(false); };
        ws.onclose  = () => { setConnected(false); setLoading(false); };
    }, [resetCountdown]);

    useEffect(() => {
        connect(market.symbol);
        return () => {
            wsRef.current?.close();
            if (cdRef.current) clearInterval(cdRef.current);
        };
    }, [market, connect]);

    const lastDigit  = digits.length > 0 ? digits[digits.length - 1] : null;
    const isEvenLast = lastDigit !== null && lastDigit % 2 === 0;
    const maxPct     = analysis ? Math.max(...analysis.digitStats.map(d => d.pct), 1) : 20;
    const cdPct      = (countdown / SIGNAL_REFRESH) * 100;

    const activeSignal = analysis?.signals.find(s => s.id === contractType);

    return (
        <div className='ait'>
            {/* ── Topbar ─────────────────────────────────────────────── */}
            <div className='ait__topbar'>
                <div className='ait__topbar-left'>
                    <div className='ait__brand-dot'/>
                    <span className='ait__topbar-title'>AI Analysis Engine</span>
                    <div className={`ait__conn-badge${connected ? ' ait__conn-badge--live' : loading ? ' ait__conn-badge--loading' : ''}`}>
                        <span className='ait__conn-dot'/>
                        {connected ? 'LIVE' : loading ? 'Connecting…' : 'Offline'}
                    </div>
                    {totalTicks > 0 && <span className='ait__tick-counter'>+{totalTicks} live ticks</span>}
                </div>
                <div className='ait__topbar-right'>
                    <select className='ait__select' value={market.symbol} onChange={e => { const m = MARKETS.find(x => x.symbol === e.target.value); if (m) setMarket(m); }}>
                        {MARKETS.map(m => <option key={m.symbol} value={m.symbol}>{m.name}</option>)}
                    </select>
                    <select className='ait__select ait__select--sm' value={tickCount} onChange={e => setTickCount(Number(e.target.value))}>
                        {TICK_OPTIONS.map(t => <option key={t} value={t}>{t} Ticks</option>)}
                    </select>
                </div>
            </div>

            {/* ── Contract type tabs ─────────────────────────────────── */}
            <div className='ait__contract-tabs'>
                {CONTRACT_TYPES.map(ct => (
                    <button
                        key={ct.id}
                        className={`ait__contract-tab ait__contract-tab--${ct.color}${contractType === ct.id ? ' ait__contract-tab--active' : ''}`}
                        onClick={() => setContractType(ct.id)}
                    >
                        <span className='ait__tab-icon'>{ct.icon}</span>
                        <span className='ait__tab-label'>{ct.label}</span>
                        {analysis && (
                            <span className={`ait__tab-conf ait__tab-conf--${ct.color}`}>
                                {analysis.signals.find(s => s.id === ct.id)?.confidence ?? '—'}%
                            </span>
                        )}
                    </button>
                ))}
            </div>

            {/* ── Main grid ─────────────────────────────────────────── */}
            <div className='ait__grid'>

                {/* ── LEFT – Status panel ── */}
                <div className='ait__col ait__col--left'>

                    {/* Last digit */}
                    <div className='ait__card ait__last-digit-card'>
                        <div className='ait__card-label'>Last Digit</div>
                        <div className={`ait__last-digit${lastDigit !== null ? (isEvenLast ? ' ait__last-digit--even' : ' ait__last-digit--odd') : ''}`}>
                            {lastDigit ?? '–'}
                        </div>
                        <div className='ait__last-digit-tag'>
                            {lastDigit !== null ? (isEvenLast ? '◑ EVEN' : '◐ ODD') : '—'}
                        </div>
                        {lastPrice !== null && <div className='ait__last-price'>{lastPrice.toFixed(5)}</div>}
                    </div>

                    {/* Market stats */}
                    <div className='ait__card ait__market-stats'>
                        <div className='ait__card-label'>Market Info</div>
                        <div className='ait__stat-rows'>
                            <div className='ait__stat-row'><span>Market</span><strong>{market.name}</strong></div>
                            <div className='ait__stat-row'><span>Volatility</span><strong className='ait__vol'>{market.vol}</strong></div>
                            <div className='ait__stat-row'><span>Sample</span><strong>{Math.min(digits.length, tickCount)} ticks</strong></div>
                            {analysis && <>
                                <div className='ait__stat-row'><span>RSI (14)</span><strong className={analysis.rsi > 60 ? 'ait__red' : analysis.rsi < 40 ? 'ait__green' : ''}>{analysis.rsi}</strong></div>
                                <div className='ait__stat-row'><span>Even / Odd</span><strong>{analysis.evenPct}% / {analysis.oddPct}%</strong></div>
                                <div className='ait__stat-row'><span>Streak</span><strong className={analysis.eoStreak.type === 'EVEN' ? 'ait__cyan' : 'ait__magenta'}>{analysis.eoStreak.count}× {analysis.eoStreak.type}</strong></div>
                                <div className='ait__stat-row'><span>Trend</span><strong className={analysis.trend > 0 ? 'ait__green' : 'ait__red'}>{analysis.trend > 0 ? '▲ Up' : '▼ Down'}</strong></div>
                            </>}
                        </div>
                    </div>

                    {/* Countdown */}
                    <div className='ait__card ait__countdown-card'>
                        <div className='ait__card-label'>Signal Refresh</div>
                        <div className='ait__countdown-ring'>
                            <svg viewBox='0 0 56 56' width='60' height='60'>
                                <circle cx='28' cy='28' r='24' fill='none' stroke='rgba(255,255,255,0.05)' strokeWidth='4'/>
                                <circle cx='28' cy='28' r='24' fill='none' stroke='url(#cdGrad)' strokeWidth='4'
                                    strokeDasharray={`${2 * Math.PI * 24}`}
                                    strokeDashoffset={`${2 * Math.PI * 24 * (1 - cdPct / 100)}`}
                                    strokeLinecap='round' transform='rotate(-90 28 28)'/>
                                <defs>
                                    <linearGradient id='cdGrad' x1='0' y1='0' x2='1' y2='0'>
                                        <stop offset='0%' stopColor='#00f5d4'/>
                                        <stop offset='100%' stopColor='#7c3aed'/>
                                    </linearGradient>
                                </defs>
                                <text x='28' y='33' textAnchor='middle' fill='#e2e8f0' fontSize='13' fontWeight='800'>{countdown}s</text>
                            </svg>
                        </div>
                        <div className='ait__countdown-label'>Next auto-update</div>
                    </div>
                </div>

                {/* ── MID – Analysis panels ── */}
                <div className='ait__col ait__col--mid'>

                    {/* Probability distribution — always shown */}
                    <div className='ait__card ait__prob-card'>
                        <div className='ait__card-label'>
                            Digit Probability Distribution
                            <span className='ait__card-sublabel'>last {Math.min(digits.length, tickCount)} ticks</span>
                        </div>
                        {analysis ? (
                            <div className='ait__prob-bars'>
                                {analysis.digitStats.map(d => {
                                    const isBest  = d.digit === analysis.sorted[0].digit;
                                    const isWorst = d.digit === analysis.sorted[analysis.sorted.length - 1].digit;
                                    const isMatch = contractType === 'MATCHES_DIFFERS' && d.digit === analysis.bestMatch.digit;
                                    const isDiff  = contractType === 'MATCHES_DIFFERS' && d.digit === analysis.bestDiffer.digit;
                                    const w = maxPct > 0 ? (d.pct / maxPct) * 100 : 10;
                                    return (
                                        <div key={d.digit} className={`ait__prob-row${isMatch ? ' ait__prob-row--match' : isDiff ? ' ait__prob-row--differ' : ''}`}>
                                            <div className={`ait__prob-digit${isBest ? ' ait__prob-digit--best' : isWorst ? ' ait__prob-digit--worst' : isMatch ? ' ait__prob-digit--match' : isDiff ? ' ait__prob-digit--differ' : ''}`}>{d.digit}</div>
                                            <div className='ait__prob-bar-track'>
                                                <div className={`ait__prob-bar${isBest ? ' ait__prob-bar--best' : isWorst ? ' ait__prob-bar--worst' : isMatch ? ' ait__prob-bar--match' : isDiff ? ' ait__prob-bar--differ' : ''}`} style={{ width: `${w}%` }}/>
                                            </div>
                                            <div className='ait__prob-pct'>{d.pct}%<span className='ait__prob-count'>({d.count})</span></div>
                                            {isBest  && <span className='ait__prob-tag ait__prob-tag--best'>🔥</span>}
                                            {isWorst && <span className='ait__prob-tag ait__prob-tag--worst'>❄</span>}
                                            {isMatch && <span className='ait__prob-tag ait__prob-tag--match'>✓ MATCH</span>}
                                            {isDiff  && <span className='ait__prob-tag ait__prob-tag--differ'>✕ DIFFER</span>}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : <div className='ait__waiting'>Waiting for data…</div>}
                    </div>

                    {/* ── Contract-specific deep analysis ── */}

                    {/* EVEN / ODD panel */}
                    {contractType === 'EVEN_ODD' && analysis && (
                        <div className='ait__card ait__eo-deep'>
                            <div className='ait__card-label'>
                                Even / Odd Analysis
                                <span className='ait__card-sublabel'>streak · split · confidence</span>
                            </div>
                            <div className='ait__eo-bars'>
                                <div className='ait__eo-row'>
                                    <span className='ait__eo-tag ait__eo-tag--even'>EVEN</span>
                                    <div className='ait__eo-track'>
                                        <div className='ait__eo-fill ait__eo-fill--even' style={{ width: `${analysis.evenPct}%` }}/>
                                    </div>
                                    <span className='ait__eo-pct'>{analysis.evenPct}%</span>
                                    <span className='ait__eo-count'>({analysis.evenCount})</span>
                                </div>
                                <div className='ait__eo-row'>
                                    <span className='ait__eo-tag ait__eo-tag--odd'>ODD</span>
                                    <div className='ait__eo-track'>
                                        <div className='ait__eo-fill ait__eo-fill--odd' style={{ width: `${analysis.oddPct}%` }}/>
                                    </div>
                                    <span className='ait__eo-pct'>{analysis.oddPct}%</span>
                                    <span className='ait__eo-count'>({analysis.oddCount})</span>
                                </div>
                            </div>
                            <div className='ait__streak-section'>
                                <div className='ait__streak-label'>Current Streak</div>
                                <div className={`ait__streak-count ait__streak-count--${analysis.eoStreak.type === 'EVEN' ? 'even' : 'odd'}`}>
                                    {analysis.eoStreak.count}×
                                </div>
                                <div className='ait__streak-type'>{analysis.eoStreak.type} in a row</div>
                                <div className='ait__streak-chips'>
                                    {digits.slice(-20).map((d, i) => (
                                        <span key={i} className={`ait__streak-chip ait__streak-chip--${d % 2 === 0 ? 'even' : 'odd'}${i === digits.slice(-20).length - 1 ? ' ait__streak-chip--latest' : ''}`}>{d}</span>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* OVER / UNDER panel */}
                    {contractType === 'OVER_UNDER' && analysis && (
                        <div className='ait__card'>
                            <div className='ait__card-label'>
                                Over / Under Barrier Analysis
                                <span className='ait__card-sublabel'>all barriers · win rates</span>
                            </div>
                            <div className='ait__ou-table'>
                                <div className='ait__ou-head'>
                                    <span>Barrier</span>
                                    <span>Over %</span>
                                    <span>Under %</span>
                                    <span>Best</span>
                                </div>
                                {analysis.ouRows.map(r => {
                                    const isBestO = analysis.bestOU.type === 'OVER'  && analysis.bestOU.barrier === r.t;
                                    const isBestU = analysis.bestOU.type === 'UNDER' && analysis.bestOU.barrier === r.t;
                                    const isBest  = isBestO || isBestU;
                                    return (
                                        <div key={r.t} className={`ait__ou-row${isBest ? ' ait__ou-row--best' : ''}`}>
                                            <span className='ait__ou-t'>{r.t}{isBest ? ' ★' : ''}</span>
                                            <span className={`ait__ou-val${isBestO ? ' ait__ou-val--hot' : ''}`}>{r.ovPct}%</span>
                                            <span className={`ait__ou-val${isBestU ? ' ait__ou-val--hot' : ''}`}>{r.unPct}%</span>
                                            <span className='ait__ou-bars'>
                                                <span className='ait__ou-mini-bar'>
                                                    <span className='ait__ou-mini-fill ait__ou-mini-fill--over' style={{ width: `${r.ovPct}%` }}/>
                                                </span>
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                            <div className='ait__ou-streak'>
                                Current streak: <strong className={analysis.ouStreak.type === 'OVER' ? 'ait__green' : 'ait__red'}>{analysis.ouStreak.count}× {analysis.ouStreak.type} {analysis.bestOU.barrier}</strong>
                            </div>
                        </div>
                    )}

                    {/* MATCHES / DIFFERS panel */}
                    {contractType === 'MATCHES_DIFFERS' && analysis && (
                        <div className='ait__card'>
                            <div className='ait__card-label'>
                                Matches / Differs Analysis
                                <span className='ait__card-sublabel'>digit frequency heat map</span>
                            </div>
                            <div className='ait__md-heat'>
                                {analysis.digitStats.map(d => {
                                    const isMatch  = d.digit === analysis.bestMatch.digit;
                                    const isDiffer = d.digit === analysis.bestDiffer.digit;
                                    const intensity = (d.pct / (maxPct || 1)) * 100;
                                    return (
                                        <div key={d.digit} className={`ait__md-cell${isMatch ? ' ait__md-cell--match' : isDiffer ? ' ait__md-cell--differ' : ''}`} style={{ '--intensity': `${intensity}%` } as React.CSSProperties}>
                                            <div className='ait__md-digit'>{d.digit}</div>
                                            <div className='ait__md-count'>{d.count}×</div>
                                            <div className='ait__md-pct'>{d.pct}%</div>
                                            {isMatch  && <div className='ait__md-badge ait__md-badge--match'>MATCH</div>}
                                            {isDiffer && <div className='ait__md-badge ait__md-badge--differ'>DIFFER</div>}
                                        </div>
                                    );
                                })}
                            </div>
                            <div className='ait__md-summary'>
                                <div className='ait__md-rec ait__md-rec--match'>
                                    <span>Best Match</span>
                                    <strong>Digit {analysis.bestMatch.digit}</strong>
                                    <span>{analysis.bestMatch.count}× · {analysis.bestMatch.pct}%</span>
                                </div>
                                <div className='ait__md-rec ait__md-rec--differ'>
                                    <span>Best Differ</span>
                                    <strong>Digit {analysis.bestDiffer.digit}</strong>
                                    <span>{analysis.bestDiffer.count}× · {analysis.bestDiffer.pct}%</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* RISE / FALL panel */}
                    {contractType === 'RISE_FALL' && analysis && (
                        <div className='ait__card'>
                            <div className='ait__card-label'>
                                Rise / Fall Analysis
                                <span className='ait__card-sublabel'>RSI · EMA · Momentum</span>
                            </div>
                            <div className='ait__rf-panels'>
                                {/* RSI Gauge */}
                                <div className='ait__rf-gauge'>
                                    <div className='ait__rf-gauge-label'>RSI (14)</div>
                                    <div className='ait__rsi-arc'>
                                        <svg viewBox='0 0 120 70' width='120' height='70'>
                                            <path d='M 10 60 A 50 50 0 0 1 110 60' fill='none' stroke='rgba(255,255,255,0.06)' strokeWidth='10' strokeLinecap='round'/>
                                            <path d='M 10 60 A 50 50 0 0 1 35 20' fill='none' stroke='rgba(248,113,113,0.3)' strokeWidth='10' strokeLinecap='round'/>
                                            <path d='M 85 20 A 50 50 0 0 1 110 60' fill='none' stroke='rgba(52,211,153,0.3)' strokeWidth='10' strokeLinecap='round'/>
                                            {(() => {
                                                const angle = ((analysis.rsi / 100) * 180 - 90) * (Math.PI / 180);
                                                const cx = 60 + 42 * Math.cos(angle);
                                                const cy = 60 + 42 * Math.sin(angle);
                                                return <circle cx={cx} cy={cy} r='7' fill={analysis.rsiZone === 'oversold' ? '#34d399' : analysis.rsiZone === 'overbought' ? '#f87171' : '#00f5d4'}/>;
                                            })()}
                                            <text x='60' y='58' textAnchor='middle' fill='#e2e8f0' fontSize='16' fontWeight='900'>{analysis.rsi}</text>
                                        </svg>
                                    </div>
                                    <div className={`ait__rsi-zone ait__rsi-zone--${analysis.rsiZone}`}>
                                        {analysis.rsiZone === 'oversold' ? '⬆ OVERSOLD — RISE expected' : analysis.rsiZone === 'overbought' ? '⬇ OVERBOUGHT — FALL expected' : '◆ NEUTRAL zone'}
                                    </div>
                                </div>
                                {/* Trend indicators */}
                                <div className='ait__rf-indicators'>
                                    <div className={`ait__rf-indicator${analysis.trend > 0 ? ' ait__rf-indicator--up' : ' ait__rf-indicator--down'}`}>
                                        <span className='ait__rf-ind-icon'>{analysis.trend > 0 ? '▲' : '▼'}</span>
                                        <div>
                                            <div className='ait__rf-ind-label'>EMA Trend</div>
                                            <div className='ait__rf-ind-value'>{analysis.trend > 0 ? 'Bullish' : 'Bearish'} ({analysis.trend.toFixed(4)}%)</div>
                                        </div>
                                    </div>
                                    <div className={`ait__rf-indicator${analysis.rfRecommendation === 'RISE' ? ' ait__rf-indicator--up' : ' ait__rf-indicator--down'}`}>
                                        <span className='ait__rf-ind-icon'>⚡</span>
                                        <div>
                                            <div className='ait__rf-ind-label'>AI Signal</div>
                                            <div className='ait__rf-ind-value'>{analysis.rfLabel} · {analysis.rfConfidence}% conf</div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* ── RIGHT – Recommendation + All signals ── */}
                <div className='ait__col ait__col--right'>

                    {/* Main recommendation for selected contract */}
                    <div className={`ait__card ait__rec-card${signalFlash ? ' ait__rec-card--flash' : ''}${activeSignal ? ` ait__rec-card--${activeSignal.color}` : ''}`}>
                        <div className='ait__card-label'>
                            AI Recommendation
                            <span className='ait__card-sublabel'>{CONTRACT_TYPES.find(c => c.id === contractType)?.label}</span>
                        </div>
                        {activeSignal ? (
                            <>
                                <div className='ait__rec-icon'>{activeSignal.icon}</div>
                                <div className='ait__rec-label'>{activeSignal.label}</div>
                                <div className='ait__rec-sublabel'>{activeSignal.sublabel}</div>
                                <div className='ait__confidence-wrap'>
                                    <div className='ait__confidence-label'>
                                        Confidence
                                        <span className='ait__confidence-num'>{activeSignal.confidence}%</span>
                                    </div>
                                    <div className='ait__confidence-track'>
                                        <div className={`ait__confidence-bar ait__confidence-bar--${activeSignal.color}`} style={{ width: `${activeSignal.confidence}%` }}/>
                                    </div>
                                </div>
                                <div className={`ait__signal-strength ait__signal-strength--${activeSignal.confidence >= 75 ? 'strong' : activeSignal.confidence >= 60 ? 'moderate' : 'weak'}`}>
                                    {activeSignal.confidence >= 75 ? '⚡ STRONG SIGNAL' : activeSignal.confidence >= 60 ? '◆ MODERATE' : '○ WEAK — wait for stronger signal'}
                                </div>
                            </>
                        ) : <div className='ait__waiting'>Analyzing…</div>}
                    </div>

                    {/* All 4 signals comparison */}
                    <div className='ait__card'>
                        <div className='ait__card-label'>All Contract Signals</div>
                        {analysis ? (
                            <div className='ait__all-signals'>
                                {analysis.signals.map(sig => (
                                    <div
                                        key={sig.id}
                                        className={`ait__sig-card ait__sig-card--${sig.color}${contractType === sig.id ? ' ait__sig-card--active' : ''}`}
                                        onClick={() => setContractType(sig.id)}
                                    >
                                        <div className='ait__sig-card-header'>
                                            <span className='ait__sig-card-type'>{sig.icon} {CONTRACT_TYPES.find(c => c.id === sig.id)?.label}</span>
                                            <span className={`ait__sig-card-conf ait__sig-card-conf--${sig.color}`}>{sig.confidence}%</span>
                                        </div>
                                        <div className='ait__sig-card-label'>{sig.label}</div>
                                        <div className='ait__sig-card-sub'>{sig.sublabel}</div>
                                        <div className='ait__sig-card-bar'>
                                            <div className={`ait__sig-card-bar-fill ait__sig-card-bar-fill--${sig.color}`} style={{ width: `${sig.confidence}%` }}/>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : <div className='ait__waiting'>Waiting for data…</div>}
                    </div>

                    {/* Dominating digits */}
                    <div className='ait__card ait__dom-card'>
                        <div className='ait__card-label'>Top Digits <span className='ait__card-sublabel'>by frequency</span></div>
                        {analysis ? (
                            <div className='ait__dom-grid'>
                                {analysis.sorted.slice(0, 5).map((d, i) => (
                                    <div key={d.digit} className={`ait__dom-item ait__dom-item--rank${i}`}>
                                        <div className='ait__dom-rank'>{['🥇','🥈','🥉','4th','5th'][i]}</div>
                                        <div className='ait__dom-num'>{d.digit}</div>
                                        <div className='ait__dom-pct'>{d.pct}%</div>
                                        <div className='ait__dom-count'>{d.count}×</div>
                                    </div>
                                ))}
                            </div>
                        ) : <div className='ait__waiting'>Waiting…</div>}
                    </div>
                </div>
            </div>

            {/* ── Tick strip ─────────────────────────────────────────── */}
            {digits.length > 0 && (
                <div className='ait__ticks-strip'>
                    <span className='ait__ticks-label'>Recent</span>
                    {digits.slice(-50).map((d, i, arr) => {
                        const isLatest = i === arr.length - 1;
                        let chipClass = 'ait__tick-chip';
                        if (contractType === 'EVEN_ODD') chipClass += d % 2 === 0 ? ' ait__tick-chip--even' : ' ait__tick-chip--odd';
                        else if (contractType === 'OVER_UNDER' && analysis) chipClass += d > analysis.bestOU.barrier ? ' ait__tick-chip--over' : ' ait__tick-chip--under';
                        else if (contractType === 'MATCHES_DIFFERS' && analysis) chipClass += d === analysis.bestMatch.digit ? ' ait__tick-chip--match' : d === analysis.bestDiffer.digit ? ' ait__tick-chip--differ' : ' ait__tick-chip--neutral';
                        else chipClass += d % 2 === 0 ? ' ait__tick-chip--even' : ' ait__tick-chip--odd';
                        if (isLatest) chipClass += ' ait__tick-chip--latest';
                        return <span key={i} className={chipClass}>{d}</span>;
                    })}
                </div>
            )}
        </div>
    );
};

export default AnalysisTool;
