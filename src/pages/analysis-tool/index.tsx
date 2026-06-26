import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getAppId, getSocketURL } from '@/components/shared';
import './analysis-tool.scss';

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

// ── Pure helpers ──────────────────────────────────────────────────────────────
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

function calcStreak(digits: number[]): { type: 'EVEN' | 'ODD'; count: number } {
    const last = digits[digits.length - 1] ?? 0;
    const type = last % 2 === 0 ? 'EVEN' : 'ODD';
    let count = 1;
    for (let i = digits.length - 2; i >= 0; i--) {
        if ((digits[i] % 2 === 0 ? 'EVEN' : 'ODD') === type) count++; else break;
    }
    return { type, count };
}

interface DigitStat { digit: number; count: number; pct: number }
interface Recommendation {
    type: string; label: string; sublabel: string; confidence: number;
    color: 'cyan' | 'magenta' | 'gold' | 'green' | 'red';
    prediction?: string;
}

function computeStats(digits: number[], prices: number[]) {
    const n = digits.length;
    const freq = new Array(10).fill(0);
    digits.forEach(d => freq[d]++);

    const digitStats: DigitStat[] = freq.map((count, digit) => ({
        digit, count, pct: n > 0 ? parseFloat(((count / n) * 100).toFixed(1)) : 0,
    }));

    const sorted = [...digitStats].sort((a, b) => b.count - a.count);
    const evenCount = digits.filter(d => d % 2 === 0).length;
    const oddCount  = n - evenCount;
    const evenPct   = n > 0 ? parseFloat(((evenCount / n) * 100).toFixed(1)) : 50;
    const oddPct    = parseFloat((100 - evenPct).toFixed(1));

    // Over/Under table
    const ouRows = Array.from({ length: 10 }, (_, t) => {
        const ov = digits.filter(d => d > t).length;
        const un = digits.filter(d => d < t).length;
        return { t, ov, ovPct: n > 0 ? parseFloat(((ov / n) * 100).toFixed(1)) : 0,
                    un, unPct: n > 0 ? parseFloat(((un / n) * 100).toFixed(1)) : 0 };
    });

    // Best recommendation
    const rsi = calcRSI(prices);
    const streak = calcStreak(digits);

    // Even/Odd confidence
    const dominant   = Math.max(evenCount, oddCount);
    const eoConf     = Math.min(97, Math.round(50 + (dominant / (n || 1) - 0.5) * 200));
    const eoType     = evenCount >= oddCount ? 'EVEN' : 'ODD';

    // Best Over/Under
    let bestOU: { t: number; type: 'OVER'|'UNDER'; pct: number; conf: number } = { t: 4, type: 'OVER', pct: 50, conf: 50 };
    for (const row of ouRows) {
        const overBase  = ((9 - row.t) / 10) * 100;
        const overExc   = row.ovPct - overBase;
        if (overExc > 0) {
            const c = Math.min(97, Math.round(50 + overExc * 2));
            if (c > bestOU.conf) bestOU = { t: row.t, type: 'OVER', pct: row.ovPct, conf: c };
        }
        const underBase = (row.t / 10) * 100;
        const underExc  = row.unPct - underBase;
        if (underExc > 0) {
            const c = Math.min(97, Math.round(50 + underExc * 2));
            if (c > bestOU.conf) bestOU = { t: row.t, type: 'UNDER', pct: row.unPct, conf: c };
        }
    }

    // Best Match/Differ
    const expected = n / 10;
    let bestMatch  = sorted[0];
    let bestDiffer = [...digitStats].sort((a, b) => a.count - b.count)[0];
    const matchConf  = Math.min(97, Math.round(50 + ((bestMatch.count  - expected) / (expected || 1)) * 50));
    const differConf = Math.min(97, Math.round(50 + ((expected - bestDiffer.count) / (expected || 1)) * 50));

    // Choose overall best recommendation
    const recs: Recommendation[] = [
        { type: eoType,   label: eoType,                sublabel: `${dominant}/${n} ticks`,     confidence: eoConf,     color: eoType === 'EVEN' ? 'cyan' : 'magenta', prediction: eoType },
        { type: bestOU.type, label: `${bestOU.type} ${bestOU.t}`, sublabel: `${bestOU.pct}% win rate`, confidence: bestOU.conf, color: bestOU.type === 'OVER' ? 'green' : 'red', prediction: String(bestOU.t) },
        { type: 'MATCH',  label: `Match ${bestMatch.digit}`,  sublabel: `${bestMatch.count}× in ${n} ticks`, confidence: matchConf,  color: 'gold',    prediction: String(bestMatch.digit) },
        { type: 'DIFFER', label: `Differ ${bestDiffer.digit}`, sublabel: `Only ${bestDiffer.count}× in ${n}`, confidence: differConf, color: 'cyan',   prediction: String(bestDiffer.digit) },
    ];
    // Rise/Fall based on RSI
    if (rsi < 35)      recs.push({ type: 'RISE', label: 'Rise', sublabel: `RSI ${rsi} — oversold`,   confidence: Math.round(50 + (35 - rsi) * 1.5), color: 'green' });
    else if (rsi > 65) recs.push({ type: 'FALL', label: 'Fall', sublabel: `RSI ${rsi} — overbought`, confidence: Math.round(50 + (rsi - 65) * 1.5), color: 'red'   });

    const bestRec = recs.sort((a, b) => b.confidence - a.confidence)[0];

    return { digitStats, sorted, evenCount, oddCount, evenPct, oddPct, ouRows, rsi, streak, bestRec };
}

// ── Component ─────────────────────────────────────────────────────────────────
const AnalysisTool: React.FC = () => {
    const [market,      setMarket]      = useState(MARKETS[4]);
    const [tickCount,   setTickCount]   = useState(100);
    const [digits,      setDigits]      = useState<number[]>([]);
    const [prices,      setPrices]      = useState<number[]>([]);
    const [lastPrice,   setLastPrice]   = useState<number | null>(null);
    const [connected,   setConnected]   = useState(false);
    const [loading,     setLoading]     = useState(false);
    const [totalTicks,  setTotalTicks]  = useState(0);
    const [countdown,   setCountdown]   = useState(SIGNAL_REFRESH);
    const [signalFlash, setSignalFlash] = useState(false);

    const wsRef      = useRef<WebSocket | null>(null);
    const digitsRef  = useRef<number[]>([]);
    const pricesRef  = useRef<number[]>([]);
    const timerRef   = useRef<ReturnType<typeof setInterval> | null>(null);
    const cdRef      = useRef<ReturnType<typeof setInterval> | null>(null);

    const stats = digits.length > 0
        ? computeStats(digits.slice(-tickCount), prices.slice(-tickCount))
        : null;

    // ── Countdown timer ──────────────────────────────────────────────────────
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

    // ── Connect WebSocket ────────────────────────────────────────────────────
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
            } catch { /* ignore */ }
        };

        ws.onerror = () => { setLoading(false); };
        ws.onclose = () => { setConnected(false); setLoading(false); };
    }, [resetCountdown]);

    useEffect(() => {
        connect(market.symbol);
        return () => {
            wsRef.current?.close();
            if (cdRef.current) clearInterval(cdRef.current);
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [market, connect]);

    const handleMarketChange = (sym: string) => {
        const m = MARKETS.find(x => x.symbol === sym);
        if (m) setMarket(m);
    };

    const lastDigit  = digits.length > 0 ? digits[digits.length - 1] : null;
    const isEvenLast = lastDigit !== null && lastDigit % 2 === 0;
    const maxPct     = stats ? Math.max(...stats.digitStats.map(d => d.pct), 1) : 20;
    const cdPct      = (countdown / SIGNAL_REFRESH) * 100;

    return (
        <div className='ait'>
            {/* ── Top bar ──────────────────────────────────────────────── */}
            <div className='ait__topbar'>
                <div className='ait__topbar-left'>
                    <div className='ait__brand-dot'/>
                    <span className='ait__topbar-title'>AI Analysis Engine</span>
                    <div className={`ait__conn-badge${connected ? ' ait__conn-badge--live' : loading ? ' ait__conn-badge--loading' : ''}`}>
                        <span className='ait__conn-dot'/>
                        {connected ? 'LIVE' : loading ? 'Connecting…' : 'Offline'}
                    </div>
                    <span className='ait__tick-counter'>{totalTicks > 0 && `+${totalTicks} ticks`}</span>
                </div>
                <div className='ait__topbar-right'>
                    <select
                        className='ait__select'
                        value={market.symbol}
                        onChange={e => handleMarketChange(e.target.value)}
                    >
                        {MARKETS.map(m => (
                            <option key={m.symbol} value={m.symbol}>{m.name}</option>
                        ))}
                    </select>
                    <select
                        className='ait__select ait__select--sm'
                        value={tickCount}
                        onChange={e => setTickCount(Number(e.target.value))}
                    >
                        {TICK_OPTIONS.map(t => (
                            <option key={t} value={t}>{t} Ticks</option>
                        ))}
                    </select>
                </div>
            </div>

            {/* ── Main grid ────────────────────────────────────────────── */}
            <div className='ait__grid'>

                {/* ── Col 1 – Last digit + Market stats ─── */}
                <div className='ait__col ait__col--left'>

                    {/* Last Digit */}
                    <div className='ait__card ait__last-digit-card'>
                        <div className='ait__card-label'>Last Digit</div>
                        <div className={`ait__last-digit${lastDigit !== null ? (isEvenLast ? ' ait__last-digit--even' : ' ait__last-digit--odd') : ''}`}>
                            {lastDigit ?? '–'}
                        </div>
                        <div className='ait__last-digit-tag'>
                            {lastDigit !== null ? (isEvenLast ? '◑ EVEN' : '◐ ODD') : '—'}
                        </div>
                        {lastPrice !== null && (
                            <div className='ait__last-price'>{lastPrice.toFixed(4)}</div>
                        )}
                    </div>

                    {/* Market Stats */}
                    <div className='ait__card ait__market-stats'>
                        <div className='ait__card-label'>Market Stats</div>
                        <div className='ait__stat-rows'>
                            <div className='ait__stat-row'>
                                <span>Market</span>
                                <strong>{market.name}</strong>
                            </div>
                            <div className='ait__stat-row'>
                                <span>Type</span>
                                <strong>{market.type}</strong>
                            </div>
                            <div className='ait__stat-row'>
                                <span>Volatility</span>
                                <strong className='ait__vol'>{market.vol}</strong>
                            </div>
                            <div className='ait__stat-row'>
                                <span>Sample Size</span>
                                <strong>{Math.min(digits.length, tickCount)} ticks</strong>
                            </div>
                            {stats && (
                                <>
                                    <div className='ait__stat-row'>
                                        <span>RSI (14)</span>
                                        <strong className={stats.rsi > 60 ? 'ait__red' : stats.rsi < 40 ? 'ait__green' : ''}>{stats.rsi}</strong>
                                    </div>
                                    <div className='ait__stat-row'>
                                        <span>Even / Odd</span>
                                        <strong>{stats.evenPct}% / {stats.oddPct}%</strong>
                                    </div>
                                    <div className='ait__stat-row'>
                                        <span>Streak</span>
                                        <strong>{stats.streak.count}× {stats.streak.type}</strong>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Signal Countdown */}
                    <div className='ait__card ait__countdown-card'>
                        <div className='ait__card-label'>Signal Refresh</div>
                        <div className='ait__countdown-ring'>
                            <svg viewBox='0 0 56 56' width='56' height='56'>
                                <circle cx='28' cy='28' r='24' fill='none' stroke='rgba(255,255,255,0.05)' strokeWidth='4'/>
                                <circle
                                    cx='28' cy='28' r='24' fill='none'
                                    stroke='url(#cdGrad)' strokeWidth='4'
                                    strokeDasharray={`${2 * Math.PI * 24}`}
                                    strokeDashoffset={`${2 * Math.PI * 24 * (1 - cdPct / 100)}`}
                                    strokeLinecap='round'
                                    transform='rotate(-90 28 28)'
                                />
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

                {/* ── Col 2 – Probability Distribution + Dominating Digits ─── */}
                <div className='ait__col ait__col--mid'>

                    {/* Probability Distribution */}
                    <div className='ait__card ait__prob-card'>
                        <div className='ait__card-label'>
                            Probability Distribution
                            <span className='ait__card-sublabel'>last {Math.min(digits.length, tickCount)} ticks • digits 0–9</span>
                        </div>
                        {stats ? (
                            <div className='ait__prob-bars'>
                                {stats.digitStats.map(d => {
                                    const isBest  = d.digit === stats.sorted[0].digit;
                                    const isWorst = d.digit === stats.sorted[stats.sorted.length - 1].digit;
                                    const widthPct = maxPct > 0 ? (d.pct / maxPct) * 100 : 10;
                                    return (
                                        <div key={d.digit} className='ait__prob-row'>
                                            <div className={`ait__prob-digit${isBest ? ' ait__prob-digit--best' : isWorst ? ' ait__prob-digit--worst' : ''}`}>
                                                {d.digit}
                                            </div>
                                            <div className='ait__prob-bar-track'>
                                                <div
                                                    className={`ait__prob-bar${isBest ? ' ait__prob-bar--best' : isWorst ? ' ait__prob-bar--worst' : ''}`}
                                                    style={{ width: `${widthPct}%` }}
                                                />
                                            </div>
                                            <div className='ait__prob-pct'>
                                                {d.pct}%
                                                <span className='ait__prob-count'>({d.count})</span>
                                            </div>
                                            {isBest  && <span className='ait__prob-tag ait__prob-tag--best'>🔥 HOT</span>}
                                            {isWorst && <span className='ait__prob-tag ait__prob-tag--worst'>❄ COLD</span>}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className='ait__waiting'>Waiting for data…</div>
                        )}
                    </div>

                    {/* Dominating Digits */}
                    <div className='ait__card ait__dom-card'>
                        <div className='ait__card-label'>
                            Dominating Digits
                            <span className='ait__card-sublabel'>top performers</span>
                        </div>
                        {stats ? (
                            <div className='ait__dom-grid'>
                                {stats.sorted.slice(0, 5).map((d, i) => (
                                    <div key={d.digit} className={`ait__dom-item ait__dom-item--rank${i}`}>
                                        <div className='ait__dom-rank'>{['🥇','🥈','🥉','4th','5th'][i]}</div>
                                        <div className='ait__dom-num'>{d.digit}</div>
                                        <div className='ait__dom-pct'>{d.pct}%</div>
                                        <div className='ait__dom-count'>{d.count}×</div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className='ait__waiting'>Waiting for data…</div>
                        )}
                    </div>
                </div>

                {/* ── Col 3 – Trade Recommendation + Even/Odd + Over/Under ─── */}
                <div className='ait__col ait__col--right'>

                    {/* Trade Recommendation */}
                    <div className={`ait__card ait__rec-card${signalFlash ? ' ait__rec-card--flash' : ''}${stats ? ` ait__rec-card--${stats.bestRec.color}` : ''}`}>
                        <div className='ait__card-label'>
                            AI Trade Recommendation
                            <span className='ait__card-sublabel'>updates every 30s</span>
                        </div>
                        {stats ? (
                            <>
                                <div className='ait__rec-type'>{stats.bestRec.type}</div>
                                <div className='ait__rec-label'>{stats.bestRec.label}</div>
                                <div className='ait__rec-sublabel'>{stats.bestRec.sublabel}</div>
                                {stats.bestRec.prediction && (
                                    <div className='ait__rec-prediction'>
                                        Digit: <strong>{stats.bestRec.prediction}</strong>
                                    </div>
                                )}
                                <div className='ait__confidence-wrap'>
                                    <div className='ait__confidence-label'>
                                        Confidence
                                        <span className='ait__confidence-num'>{stats.bestRec.confidence}%</span>
                                    </div>
                                    <div className='ait__confidence-track'>
                                        <div
                                            className={`ait__confidence-bar ait__confidence-bar--${stats.bestRec.color}`}
                                            style={{ width: `${stats.bestRec.confidence}%` }}
                                        />
                                    </div>
                                </div>
                            </>
                        ) : (
                            <div className='ait__waiting'>Analyzing…</div>
                        )}
                    </div>

                    {/* Even / Odd */}
                    <div className='ait__card ait__eo-card'>
                        <div className='ait__card-label'>Even / Odd Split</div>
                        {stats ? (
                            <>
                                <div className='ait__eo-bars'>
                                    <div className='ait__eo-row'>
                                        <span className='ait__eo-tag ait__eo-tag--even'>EVEN</span>
                                        <div className='ait__eo-track'>
                                            <div className='ait__eo-fill ait__eo-fill--even' style={{ width: `${stats.evenPct}%` }}/>
                                        </div>
                                        <span className='ait__eo-pct'>{stats.evenPct}%</span>
                                    </div>
                                    <div className='ait__eo-row'>
                                        <span className='ait__eo-tag ait__eo-tag--odd'>ODD</span>
                                        <div className='ait__eo-track'>
                                            <div className='ait__eo-fill ait__eo-fill--odd' style={{ width: `${stats.oddPct}%` }}/>
                                        </div>
                                        <span className='ait__eo-pct'>{stats.oddPct}%</span>
                                    </div>
                                </div>
                                <div className={`ait__eo-rec ait__eo-rec--${stats.evenCount >= stats.oddCount ? 'even' : 'odd'}`}>
                                    Recommendation: {stats.evenCount >= stats.oddCount ? 'EVEN' : 'ODD'}
                                </div>
                            </>
                        ) : (
                            <div className='ait__waiting'>Waiting…</div>
                        )}
                    </div>

                    {/* Over / Under table */}
                    <div className='ait__card ait__ou-card'>
                        <div className='ait__card-label'>Over / Under Table</div>
                        {stats ? (
                            <div className='ait__ou-table'>
                                <div className='ait__ou-head'>
                                    <span>Barrier</span>
                                    <span>Over %</span>
                                    <span>Under %</span>
                                </div>
                                {stats.ouRows.map(r => {
                                    const bestOver  = stats.bestRec.type === 'OVER'  && stats.bestRec.prediction === String(r.t);
                                    const bestUnder = stats.bestRec.type === 'UNDER' && stats.bestRec.prediction === String(r.t);
                                    return (
                                        <div key={r.t} className={`ait__ou-row${bestOver || bestUnder ? ' ait__ou-row--best' : ''}`}>
                                            <span className='ait__ou-t'>{r.t}{bestOver || bestUnder ? ' ★' : ''}</span>
                                            <span className={`ait__ou-val${bestOver ? ' ait__ou-val--hot' : ''}`}>{r.ovPct}%</span>
                                            <span className={`ait__ou-val${bestUnder ? ' ait__ou-val--hot' : ''}`}>{r.unPct}%</span>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className='ait__waiting'>Waiting…</div>
                        )}
                    </div>
                </div>
            </div>

            {/* ── Recent ticks strip ───────────────────────────────────── */}
            {digits.length > 0 && (
                <div className='ait__ticks-strip'>
                    <span className='ait__ticks-label'>Recent digits</span>
                    {digits.slice(-40).map((d, i) => (
                        <span
                            key={i}
                            className={`ait__tick-chip${i === digits.slice(-40).length - 1 ? ' ait__tick-chip--latest' : ''}${d % 2 === 0 ? ' ait__tick-chip--even' : ' ait__tick-chip--odd'}`}
                        >
                            {d}
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
};

export default AnalysisTool;
