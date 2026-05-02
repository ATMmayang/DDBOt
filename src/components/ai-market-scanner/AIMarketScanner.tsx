import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getAppId, getSocketURL } from '@/components/shared';
import './ai-market-scanner.scss';

const MARKETS = [
    { symbol: 'R_10',    name: 'Volatility 10',      short: 'V10'   },
    { symbol: 'R_25',    name: 'Volatility 25',      short: 'V25'   },
    { symbol: 'R_50',    name: 'Volatility 50',      short: 'V50'   },
    { symbol: 'R_75',    name: 'Volatility 75',      short: 'V75'   },
    { symbol: 'R_100',   name: 'Volatility 100',     short: 'V100'  },
    { symbol: '1HZ10V',  name: 'Volatility 10 (1s)', short: 'V10s'  },
    { symbol: '1HZ25V',  name: 'Volatility 25 (1s)', short: 'V25s'  },
    { symbol: '1HZ50V',  name: 'Volatility 50 (1s)', short: 'V50s'  },
    { symbol: '1HZ75V',  name: 'Volatility 75 (1s)', short: 'V75s'  },
    { symbol: '1HZ100V', name: 'Volatility 100 (1s)', short: 'V100s' },
];

type ContractType = 'RISE' | 'FALL' | 'EVEN' | 'ODD' | 'OVER' | 'UNDER' | 'MATCH' | 'DIFFER';
type SignalColor = 'green' | 'red' | 'blue' | 'purple' | 'amber';

interface ContractSignal {
    contractType: ContractType;
    prediction: string;
    confidence: number;
    label: string;
    sublabel: string;
    color: SignalColor;
}

interface MarketResult {
    symbol: string;
    name: string;
    short: string;
    bestSignal: ContractSignal;
    allSignals: ContractSignal[];
    rsi: number;
    lastPrice: number;
    lastDigit: number;
    digitFreq: number[];
}

function getLastDigit(price: number): number {
    const s = price.toString();
    for (let i = s.length - 1; i >= 0; i--) {
        if (s[i] >= '0' && s[i] <= '9') return parseInt(s[i]);
    }
    return 0;
}

function calcRSI(prices: number[], period = 14): number {
    if (prices.length < period + 1) return 50;
    let gains = 0, losses = 0;
    for (let i = prices.length - period; i < prices.length; i++) {
        const diff = prices[i] - prices[i - 1];
        if (diff >= 0) gains += diff; else losses -= diff;
    }
    const ag = gains / period, al = losses / period;
    if (al === 0) return 100;
    return 100 - 100 / (1 + ag / al);
}

function calcEMA(prices: number[], period: number): number {
    const k = 2 / (period + 1);
    let ema = prices[0];
    for (let i = 1; i < prices.length; i++) ema = prices[i] * k + ema * (1 - k);
    return ema;
}

function analyzeRiseFall(prices: number[]): ContractSignal {
    const rsi = calcRSI(prices);
    const ema5  = calcEMA(prices.slice(-15), 5);
    const ema20 = calcEMA(prices.slice(-25), 20);
    const trend = ((ema5 - ema20) / ema20) * 100;
    const p = prices;
    const momentum = ((p[p.length - 1] - p[p.length - 6]) / p[p.length - 6]) * 100;
    const last6 = p.slice(-6);
    const consecutiveUp = last6.filter((v, i) => i > 0 && v > last6[i - 1]).length;

    let riseScore = 0, fallScore = 0;
    // RSI
    if      (rsi < 30) riseScore += 3;
    else if (rsi < 40) riseScore += 2;
    else if (rsi < 48) riseScore += 1;
    else if (rsi > 70) fallScore += 3;
    else if (rsi > 60) fallScore += 2;
    else if (rsi > 52) fallScore += 1;
    // EMA trend
    if      (trend >  0.015) riseScore += 3;
    else if (trend >  0.005) riseScore += 2;
    else if (trend >  0)     riseScore += 1;
    else if (trend < -0.015) fallScore += 3;
    else if (trend < -0.005) fallScore += 2;
    else                     fallScore += 1;
    // Momentum
    if      (momentum >  0.008) riseScore += 2;
    else if (momentum >  0.003) riseScore += 1;
    else if (momentum < -0.008) fallScore += 2;
    else if (momentum < -0.003) fallScore += 1;
    // Consecutive candles
    if      (consecutiveUp >= 4) riseScore += 2;
    else if (consecutiveUp <= 1) fallScore += 2;
    else if (consecutiveUp >= 3) riseScore += 1;

    const total = riseScore + fallScore || 1;
    const isRise = riseScore >= fallScore;
    const conf = Math.min(95, Math.round(50 + (Math.max(riseScore, fallScore) / total) * 45));

    return {
        contractType: isRise ? 'RISE' : 'FALL',
        prediction: '',
        confidence: conf,
        label: isRise ? '▲ Rise' : '▼ Fall',
        sublabel: isRise ? 'Price Rising' : 'Price Falling',
        color: isRise ? 'green' : 'red',
    };
}

function analyzeEvenOdd(digits: number[]): ContractSignal {
    const recent = digits.slice(-40);
    const evenCount = recent.filter(d => d % 2 === 0).length;
    const oddCount  = recent.length - evenCount;
    const isEven = evenCount > oddCount;
    const dominant = Math.max(evenCount, oddCount);
    const conf = Math.min(95, Math.round(50 + (dominant / recent.length - 0.5) * 200));

    return {
        contractType: isEven ? 'EVEN' : 'ODD',
        prediction: isEven ? 'EVEN' : 'ODD',
        confidence: Math.max(50, conf),
        label: isEven ? 'Even' : 'Odd',
        sublabel: `${dominant}/${recent.length} recent`,
        color: 'blue',
    };
}

function analyzeOverUnder(digits: number[]): ContractSignal {
    const recent = digits.slice(-40);
    let best: ContractSignal | null = null;

    for (let t = 0; t <= 8; t++) {
        const wins    = recent.filter(d => d > t).length;
        const rate    = wins / recent.length;
        const base    = (9 - t) / 10;
        const excess  = rate - base;
        if (excess <= 0) continue;
        const conf = Math.min(95, Math.round(50 + excess * 300));
        if (!best || conf > best.confidence) {
            best = {
                contractType: 'OVER',
                prediction: String(t),
                confidence: conf,
                label: `Over ${t}`,
                sublabel: `${Math.round(rate * 100)}% win rate`,
                color: 'green',
            };
        }
    }
    for (let t = 1; t <= 9; t++) {
        const wins   = recent.filter(d => d < t).length;
        const rate   = wins / recent.length;
        const base   = t / 10;
        const excess = rate - base;
        if (excess <= 0) continue;
        const conf = Math.min(95, Math.round(50 + excess * 300));
        if (!best || conf > best.confidence) {
            best = {
                contractType: 'UNDER',
                prediction: String(t),
                confidence: conf,
                label: `Under ${t}`,
                sublabel: `${Math.round(rate * 100)}% win rate`,
                color: 'red',
            };
        }
    }

    return best ?? {
        contractType: 'OVER', prediction: '4',
        confidence: 50, label: 'Over 4',
        sublabel: 'Neutral', color: 'green',
    };
}

function analyzeMatchesDiffers(digits: number[]): ContractSignal {
    const recent = digits.slice(-40);
    const freq   = new Array(10).fill(0);
    recent.forEach(d => freq[d]++);
    const expected = recent.length / 10;

    let bestMatchDigit = 0, bestMatchExcess = -Infinity;
    let bestDifferDigit = 0, bestDifferDeficit = -Infinity;

    for (let d = 0; d <= 9; d++) {
        const excess   = freq[d] - expected;
        const deficit  = expected - freq[d];
        if (excess   > bestMatchExcess)   { bestMatchExcess   = excess;   bestMatchDigit  = d; }
        if (deficit  > bestDifferDeficit) { bestDifferDeficit = deficit;  bestDifferDigit = d; }
    }

    const matchConf  = Math.min(95, Math.round(50 + (bestMatchExcess  / expected) * 50));
    const differConf = Math.min(95, Math.round(50 + (bestDifferDeficit / expected) * 50));

    if (matchConf >= differConf && bestMatchExcess > 0) {
        return {
            contractType: 'MATCH',
            prediction: String(bestMatchDigit),
            confidence: matchConf,
            label: `Match ${bestMatchDigit}`,
            sublabel: `Appeared ${freq[bestMatchDigit]}× recently`,
            color: 'purple',
        };
    }
    return {
        contractType: 'DIFFER',
        prediction: String(bestDifferDigit),
        confidence: Math.max(50, differConf),
        label: `Differ ${bestDifferDigit}`,
        sublabel: `Only ${freq[bestDifferDigit]}× recently`,
        color: 'amber',
    };
}

function analyzeMarket(prices: number[], market: typeof MARKETS[0]): MarketResult {
    const digits   = prices.map(getLastDigit);
    const rsi      = Math.round(calcRSI(prices));
    const lastPrice = prices[prices.length - 1];
    const lastDigit = digits[digits.length - 1];
    const digitFreq = new Array(10).fill(0);
    digits.slice(-40).forEach(d => digitFreq[d]++);

    const signals: ContractSignal[] = [
        analyzeRiseFall(prices),
        analyzeEvenOdd(digits),
        analyzeOverUnder(digits),
        analyzeMatchesDiffers(digits),
    ];

    signals.sort((a, b) => b.confidence - a.confidence);
    const bestSignal = signals[0];

    return { symbol: market.symbol, name: market.name, short: market.short, bestSignal, allSignals: signals, rsi, lastPrice, lastDigit, digitFreq };
}

const SCAN_INTERVAL = 30000;

const CONTRACT_ICONS: Record<ContractType, string> = {
    RISE: '▲', FALL: '▼', EVEN: '◑', ODD: '◐', OVER: '⬆', UNDER: '⬇', MATCH: '◎', DIFFER: '✕',
};

type FilterType = 'ALL' | 'DIGITS' | 'RISE_FALL';

const AIMarketScanner: React.FC = () => {
    const [isOpen,       setIsOpen]       = useState(false);
    const [isScanning,   setIsScanning]   = useState(false);
    const [results,      setResults]      = useState<MarketResult[]>([]);
    const [lastScan,     setLastScan]     = useState<Date | null>(null);
    const [countdown,    setCountdown]    = useState(0);
    const [scanProgress, setScanProgress] = useState(0);
    const [error,        setError]        = useState<string | null>(null);
    const [isDragging,   setIsDragging]   = useState(false);
    const [position,     setPosition]     = useState({ x: Math.max(0, window.innerWidth - 460), y: 72 });
    const [minimized,    setMinimized]    = useState(false);
    const [filter,       setFilter]       = useState<FilterType>('ALL');

    const dragStart    = useRef<{ mx: number; my: number; px: number; py: number } | null>(null);
    const panelRef     = useRef<HTMLDivElement>(null);
    const scanTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const wsRef        = useRef<WebSocket | null>(null);

    const fetchTicks = (ws: WebSocket, symbol: string, reqId: number): Promise<number[]> =>
        new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error(`Timeout: ${symbol}`)), 9000);
            const handler = (e: MessageEvent) => {
                try {
                    const d = JSON.parse(e.data);
                    if (d.req_id !== reqId) return;
                    clearTimeout(timeout);
                    ws.removeEventListener('message', handler);
                    if (d.error) reject(new Error(d.error.message));
                    else resolve((d.history?.prices ?? []).map(Number));
                } catch {}
            };
            ws.addEventListener('message', handler);
            ws.send(JSON.stringify({ ticks_history: symbol, count: 60, end: 'latest', req_id: reqId }));
        });

    const runScan = useCallback(async () => {
        setIsScanning(true);
        setError(null);
        setScanProgress(0);
        try {
            const server = getSocketURL().replace(/[^a-zA-Z0-9.-]/g, '');
            const appId  = (getAppId() ?? '36544').toString().replace(/\D/g, '');
            const ws     = new WebSocket(`wss://${server}/websockets/v3?app_id=${appId}`);
            wsRef.current = ws;

            await new Promise<void>((res, rej) => {
                const t = setTimeout(() => rej(new Error('Connection timeout')), 9000);
                ws.onopen  = () => { clearTimeout(t); res(); };
                ws.onerror = () => { clearTimeout(t); rej(new Error('WebSocket error')); };
            });

            const scanResults: MarketResult[] = [];
            for (let i = 0; i < MARKETS.length; i++) {
                try {
                    const prices = await fetchTicks(ws, MARKETS[i].symbol, i + 1);
                    if (prices.length >= 30) scanResults.push(analyzeMarket(prices, MARKETS[i]));
                } catch {}
                setScanProgress(Math.round(((i + 1) / MARKETS.length) * 100));
            }

            ws.close();
            wsRef.current = null;

            scanResults.sort((a, b) => b.bestSignal.confidence - a.bestSignal.confidence);
            setResults(scanResults);
            setLastScan(new Date());
            setCountdown(SCAN_INTERVAL / 1000);
        } catch (e: any) {
            setError(e?.message ?? 'Scan failed');
        } finally {
            setIsScanning(false);
            setScanProgress(0);
        }
    }, []);

    useEffect(() => {
        if (!isOpen) return;
        runScan();
        scanTimerRef.current = setInterval(runScan, SCAN_INTERVAL);
        return () => {
            if (scanTimerRef.current) clearInterval(scanTimerRef.current);
            wsRef.current?.close();
        };
    }, [isOpen, runScan]);

    useEffect(() => {
        if (!lastScan) return;
        if (countdownRef.current) clearInterval(countdownRef.current);
        countdownRef.current = setInterval(() => setCountdown(p => (p > 0 ? p - 1 : 0)), 1000);
        return () => { if (countdownRef.current) clearInterval(countdownRef.current); };
    }, [lastScan]);

    const onHeaderMouseDown = (e: React.MouseEvent) => {
        if ((e.target as HTMLElement).closest('button')) return;
        e.preventDefault();
        dragStart.current = { mx: e.clientX, my: e.clientY, px: position.x, py: position.y };
        setIsDragging(true);
    };

    useEffect(() => {
        if (!isDragging) return;
        const onMove = (e: MouseEvent) => {
            if (!dragStart.current) return;
            const w = panelRef.current?.offsetWidth ?? 440;
            const h = panelRef.current?.offsetHeight ?? 520;
            setPosition({
                x: Math.max(0, Math.min(dragStart.current.px + e.clientX - dragStart.current.mx, window.innerWidth  - w)),
                y: Math.max(0, Math.min(dragStart.current.py + e.clientY - dragStart.current.my, window.innerHeight - h)),
            });
        };
        const onUp = () => { setIsDragging(false); dragStart.current = null; };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
    }, [isDragging]);

    const filtered = results.filter(r => {
        if (filter === 'DIGITS')    return ['EVEN','ODD','OVER','UNDER','MATCH','DIFFER'].includes(r.bestSignal.contractType);
        if (filter === 'RISE_FALL') return ['RISE','FALL'].includes(r.bestSignal.contractType);
        return true;
    });

    const topSignal = filtered[0];

    const colorClass = (c: SignalColor) => `ai-scanner__signal--${c}`;

    return (
        <>
            <button
                className={`ai-scanner__fab${isOpen ? ' ai-scanner__fab--active' : ''}${isScanning ? ' ai-scanner__fab--scanning' : ''}`}
                onClick={() => setIsOpen(v => !v)}
                title='AI Market Scanner'
            >
                <span className={`ai-scanner__fab-icon${isScanning ? ' ai-scanner__fab-icon--spin' : ''}`}>
                    <svg viewBox='0 0 24 24' fill='none' width='20' height='20'>
                        <path d='M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2z' stroke='currentColor' strokeWidth='1.5'/>
                        <circle cx='12' cy='12' r='3' fill='currentColor'/>
                        <path d='M12 2v3M12 19v3M2 12h3M19 12h3M5.64 5.64l2.12 2.12M16.24 16.24l2.12 2.12M5.64 18.36l2.12-2.12M16.24 7.76l2.12-2.12' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                    </svg>
                </span>
                <span className='ai-scanner__fab-label'>AI Scanner</span>
                {isScanning && <span className='ai-scanner__fab-pulse'/>}
                {!isScanning && results.length > 0 && topSignal && (
                    <span className={`ai-scanner__fab-badge ai-scanner__fab-badge--${topSignal.bestSignal.color}`}>
                        {CONTRACT_ICONS[topSignal.bestSignal.contractType]}
                    </span>
                )}
            </button>

            {isOpen && (
                <div
                    ref={panelRef}
                    className={`ai-scanner__panel${minimized ? ' ai-scanner__panel--minimized' : ''}${isDragging ? ' ai-scanner__panel--dragging' : ''}`}
                    style={{ left: position.x, top: position.y }}
                >
                    {/* Header */}
                    <div className='ai-scanner__header' onMouseDown={onHeaderMouseDown}>
                        <div className='ai-scanner__header-left'>
                            <span className='ai-scanner__header-icon'>
                                <svg viewBox='0 0 24 24' fill='none' width='15' height='15'>
                                    <path d='M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2z' stroke='currentColor' strokeWidth='1.5'/>
                                    <circle cx='12' cy='12' r='3' fill='currentColor'/>
                                    <path d='M12 2v3M12 19v3M2 12h3M19 12h3' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                                </svg>
                            </span>
                            <span className='ai-scanner__header-title'>AI Market Scanner</span>
                            {isScanning && (
                                <span className='ai-scanner__badge ai-scanner__badge--live'>
                                    <span className='ai-scanner__badge-dot'/>Scanning
                                </span>
                            )}
                        </div>
                        <div className='ai-scanner__header-actions'>
                            <button className='ai-scanner__hbtn' onClick={runScan} disabled={isScanning} title='Refresh'>
                                <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                                    <path d='M1 4v6h6M3.51 15a9 9 0 1 0 .49-3' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'/>
                                </svg>
                            </button>
                            <button className='ai-scanner__hbtn' onClick={() => setMinimized(v => !v)} title={minimized ? 'Expand' : 'Minimize'}>
                                <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                                    <path d={minimized ? 'M5 15l7-7 7 7' : 'M19 9l-7 7-7-7'} stroke='currentColor' strokeWidth='2' strokeLinecap='round'/>
                                </svg>
                            </button>
                            <button className='ai-scanner__hbtn ai-scanner__hbtn--close' onClick={() => setIsOpen(false)} title='Close'>
                                <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                                    <path d='M18 6L6 18M6 6l12 12' stroke='currentColor' strokeWidth='2' strokeLinecap='round'/>
                                </svg>
                            </button>
                        </div>
                    </div>

                    {!minimized && (
                        <div className='ai-scanner__body'>

                            {/* Loading state */}
                            {isScanning && results.length === 0 ? (
                                <div className='ai-scanner__loading'>
                                    <div className='ai-scanner__radar'>
                                        <div className='ai-scanner__radar-sweep'/>
                                        {MARKETS.map((m, i) => (
                                            <div key={m.symbol} className='ai-scanner__radar-dot' style={{
                                                left: `${50 + 39 * Math.cos((i / MARKETS.length) * 2 * Math.PI - Math.PI / 2)}%`,
                                                top:  `${50 + 39 * Math.sin((i / MARKETS.length) * 2 * Math.PI - Math.PI / 2)}%`,
                                            }}/>
                                        ))}
                                        <div className='ai-scanner__radar-center'>
                                            <span>AI</span>
                                        </div>
                                    </div>
                                    <p className='ai-scanner__loading-text'>Scanning all {MARKETS.length} volatility markets<br/><em>Analyzing Rise/Fall · Even/Odd · Over/Under · Match/Differ</em></p>
                                    <div className='ai-scanner__progress-bar'><div className='ai-scanner__progress-fill' style={{ width: `${scanProgress}%` }}/></div>
                                    <p className='ai-scanner__progress-pct'>{scanProgress}%</p>
                                </div>

                            ) : error ? (
                                <div className='ai-scanner__error'>
                                    <span>⚠ {error}</span>
                                    <button className='ai-scanner__retry-btn' onClick={runScan}>Retry</button>
                                </div>

                            ) : results.length > 0 ? (
                                <>
                                    {/* Best signal banner */}
                                    {topSignal && (
                                        <div className={`ai-scanner__top ai-scanner__top--${topSignal.bestSignal.color}`}>
                                            <div className='ai-scanner__top-badge'>
                                                <svg viewBox='0 0 24 24' width='11' height='11' fill='currentColor'><polygon points='12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26'/></svg>
                                                BEST SIGNAL
                                            </div>
                                            <div className='ai-scanner__top-row'>
                                                <span className='ai-scanner__top-market'>{topSignal.name}</span>
                                                <span className={`ai-scanner__signal-chip ai-scanner__signal-chip--${topSignal.bestSignal.color}`}>
                                                    {CONTRACT_ICONS[topSignal.bestSignal.contractType]} {topSignal.bestSignal.label}
                                                </span>
                                            </div>
                                            <div className='ai-scanner__top-meta'>
                                                <span className='ai-scanner__top-conf'>{topSignal.bestSignal.confidence}% confidence</span>
                                                <span className='ai-scanner__top-sub'>RSI {topSignal.rsi} · Last digit: {topSignal.lastDigit}</span>
                                            </div>
                                            <div className='ai-scanner__top-sub2'>{topSignal.bestSignal.sublabel}</div>
                                            {/* Mini digit freq bar */}
                                            <div className='ai-scanner__digit-freq'>
                                                {topSignal.digitFreq.map((f, d) => (
                                                    <div key={d} className={`ai-scanner__digit-bar ${String(d) === topSignal.bestSignal.prediction ? 'ai-scanner__digit-bar--highlight' : ''}`}>
                                                        <div className='ai-scanner__digit-bar-fill' style={{ height: `${Math.min(100, (f / 8) * 100)}%` }}/>
                                                        <span className='ai-scanner__digit-bar-label'>{d}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Filter tabs */}
                                    <div className='ai-scanner__filters'>
                                        {(['ALL','RISE_FALL','DIGITS'] as FilterType[]).map(f => (
                                            <button key={f} className={`ai-scanner__filter-btn${filter === f ? ' ai-scanner__filter-btn--active' : ''}`} onClick={() => setFilter(f)}>
                                                {f === 'ALL' ? 'All' : f === 'RISE_FALL' ? '▲▼ Rise/Fall' : '# Digits'}
                                            </button>
                                        ))}
                                    </div>

                                    {/* Market table */}
                                    <div className='ai-scanner__table'>
                                        <div className='ai-scanner__thead'>
                                            <span>Market</span>
                                            <span>Best Signal</span>
                                            <span>Conf</span>
                                            <span>RSI</span>
                                        </div>
                                        {filtered.map(r => (
                                            <div key={r.symbol} className={`ai-scanner__trow${r.symbol === topSignal?.symbol ? ' ai-scanner__trow--top' : ''}`}>
                                                <span className='ai-scanner__trow-mkt'>
                                                    <span className={`ai-scanner__mkt-led ai-scanner__mkt-led--${r.bestSignal.color}`}/>
                                                    <span>{r.short}</span>
                                                </span>
                                                <span className={`ai-scanner__trow-sig ${colorClass(r.bestSignal.color)}`}>
                                                    <span className='ai-scanner__sig-icon'>{CONTRACT_ICONS[r.bestSignal.contractType]}</span>
                                                    {r.bestSignal.label}
                                                </span>
                                                <span className='ai-scanner__trow-conf'>
                                                    <span className='ai-scanner__cbar'>
                                                        <span className={`ai-scanner__cbar-fill ai-scanner__cbar-fill--${r.bestSignal.color}`} style={{ width: `${r.bestSignal.confidence}%` }}/>
                                                    </span>
                                                    <span className='ai-scanner__cval'>{r.bestSignal.confidence}%</span>
                                                </span>
                                                <span className={`ai-scanner__trow-rsi ${r.rsi < 35 ? 'ai-scanner__rsi--low' : r.rsi > 65 ? 'ai-scanner__rsi--high' : ''}`}>
                                                    {r.rsi}
                                                </span>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Footer */}
                                    <div className='ai-scanner__footer'>
                                        <span className='ai-scanner__ft-time'>Scanned at {lastScan?.toLocaleTimeString()}</span>
                                        {!isScanning && countdown > 0 ? (
                                            <span className='ai-scanner__ft-cd'>
                                                Refresh in {countdown}s
                                                <span className='ai-scanner__cdbar'><span style={{ width: `${((SCAN_INTERVAL/1000 - countdown)/(SCAN_INTERVAL/1000))*100}%` }}/></span>
                                            </span>
                                        ) : isScanning ? (
                                            <span className='ai-scanner__badge ai-scanner__badge--live'><span className='ai-scanner__badge-dot'/>Refreshing</span>
                                        ) : null}
                                    </div>
                                </>
                            ) : null}
                        </div>
                    )}
                </div>
            )}
        </>
    );
};

export default AIMarketScanner;
