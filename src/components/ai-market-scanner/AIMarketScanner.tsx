import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getAppId, getSocketURL } from '@/components/shared';
import './ai-market-scanner.scss';

const MARKETS = [
    { symbol: 'R_10',    name: 'Vol 10',      short: 'V10'   },
    { symbol: 'R_25',    name: 'Vol 25',      short: 'V25'   },
    { symbol: 'R_50',    name: 'Vol 50',      short: 'V50'   },
    { symbol: 'R_75',    name: 'Vol 75',      short: 'V75'   },
    { symbol: 'R_100',   name: 'Vol 100',     short: 'V100'  },
    { symbol: '1HZ10V',  name: 'Vol 10 (1s)', short: 'V10s'  },
    { symbol: '1HZ25V',  name: 'Vol 25 (1s)', short: 'V25s'  },
    { symbol: '1HZ50V',  name: 'Vol 50 (1s)', short: 'V50s'  },
    { symbol: '1HZ75V',  name: 'Vol 75 (1s)', short: 'V75s'  },
    { symbol: '1HZ100V', name: 'Vol 100 (1s)', short: 'V100s' },
];

type Signal = 'RISE' | 'FALL' | 'NEUTRAL';

interface MarketResult {
    symbol: string;
    name: string;
    short: string;
    signal: Signal;
    confidence: number;
    rsi: number;
    trend: number;
    lastPrice: number;
    change: number;
}

function calcRSI(prices: number[], period = 14): number {
    if (prices.length < period + 1) return 50;
    let gains = 0;
    let losses = 0;
    for (let i = prices.length - period; i < prices.length; i++) {
        const diff = prices[i] - prices[i - 1];
        if (diff >= 0) gains += diff;
        else losses -= diff;
    }
    const avgGain = gains / period;
    const avgLoss = losses / period;
    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - 100 / (1 + rs);
}

function calcEMA(prices: number[], period: number): number {
    const k = 2 / (period + 1);
    let ema = prices[0];
    for (let i = 1; i < prices.length; i++) {
        ema = prices[i] * k + ema * (1 - k);
    }
    return ema;
}

function analyzeMarket(prices: number[], market: typeof MARKETS[0]): MarketResult {
    const rsi = calcRSI(prices);
    const emaFast = calcEMA(prices.slice(-10), 5);
    const emaSlow = calcEMA(prices.slice(-20), 20);
    const trend = ((emaFast - emaSlow) / emaSlow) * 100;
    const last5 = prices.slice(-5);
    const momentum = ((last5[last5.length - 1] - last5[0]) / last5[0]) * 100;
    const lastPrice = prices[prices.length - 1];
    const prevPrice = prices[prices.length - 6] ?? prices[0];
    const change = ((lastPrice - prevPrice) / prevPrice) * 100;

    let riseVotes = 0;
    let fallVotes = 0;

    if (rsi < 35) riseVotes += 2;
    else if (rsi < 45) riseVotes += 1;
    else if (rsi > 65) fallVotes += 2;
    else if (rsi > 55) fallVotes += 1;

    if (trend > 0.01) riseVotes += 2;
    else if (trend > 0) riseVotes += 1;
    else if (trend < -0.01) fallVotes += 2;
    else fallVotes += 1;

    if (momentum > 0.005) riseVotes += 1;
    else if (momentum < -0.005) fallVotes += 1;

    const total = riseVotes + fallVotes;
    let signal: Signal = 'NEUTRAL';
    let confidence = 50;

    if (riseVotes > fallVotes) {
        signal = 'RISE';
        confidence = Math.min(95, 50 + ((riseVotes / total) * 50));
    } else if (fallVotes > riseVotes) {
        signal = 'FALL';
        confidence = Math.min(95, 50 + ((fallVotes / total) * 50));
    } else {
        confidence = 50;
    }

    return {
        symbol: market.symbol,
        name: market.name,
        short: market.short,
        signal,
        confidence: Math.round(confidence),
        rsi: Math.round(rsi),
        trend: parseFloat(trend.toFixed(4)),
        lastPrice,
        change: parseFloat(change.toFixed(4)),
    };
}

const SCAN_INTERVAL = 30000;

const AIMarketScanner: React.FC = () => {
    const [isOpen, setIsOpen] = useState(false);
    const [isScanning, setIsScanning] = useState(false);
    const [results, setResults] = useState<MarketResult[]>([]);
    const [lastScan, setLastScan] = useState<Date | null>(null);
    const [countdown, setCountdown] = useState(0);
    const [scanProgress, setScanProgress] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [position, setPosition] = useState({ x: window.innerWidth - 420, y: 80 });
    const [minimized, setMinimized] = useState(false);

    const dragStart = useRef<{ mx: number; my: number; px: number; py: number } | null>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const scanTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const wsRef = useRef<WebSocket | null>(null);

    const fetchTicksForSymbol = (ws: WebSocket, symbol: string, reqId: number): Promise<number[]> => {
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error(`Timeout for ${symbol}`)), 8000);

            const handler = (e: MessageEvent) => {
                try {
                    const data = JSON.parse(e.data);
                    if (data.req_id === reqId && data.history) {
                        clearTimeout(timeout);
                        ws.removeEventListener('message', handler);
                        const prices: number[] = (data.history.prices ?? []).map(Number);
                        resolve(prices);
                    }
                    if (data.req_id === reqId && data.error) {
                        clearTimeout(timeout);
                        ws.removeEventListener('message', handler);
                        reject(new Error(data.error.message));
                    }
                } catch {}
            };

            ws.addEventListener('message', handler);
            ws.send(JSON.stringify({
                ticks_history: symbol,
                count: 60,
                end: 'latest',
                req_id: reqId,
            }));
        });
    };

    const runScan = useCallback(async () => {
        setIsScanning(true);
        setError(null);
        setScanProgress(0);

        try {
            const server = getSocketURL().replace(/[^a-zA-Z0-9.-]/g, '');
            const appId = (getAppId() ?? '36544').toString().replace(/[^0-9]/g, '');
            const wsUrl = `wss://${server}/websockets/v3?app_id=${appId}`;

            const ws = new WebSocket(wsUrl);
            wsRef.current = ws;

            await new Promise<void>((resolve, reject) => {
                const t = setTimeout(() => reject(new Error('WS connect timeout')), 8000);
                ws.onopen = () => { clearTimeout(t); resolve(); };
                ws.onerror = () => { clearTimeout(t); reject(new Error('WS error')); };
            });

            const scanResults: MarketResult[] = [];
            for (let i = 0; i < MARKETS.length; i++) {
                const market = MARKETS[i];
                try {
                    const prices = await fetchTicksForSymbol(ws, market.symbol, i + 1);
                    if (prices.length >= 20) {
                        scanResults.push(analyzeMarket(prices, market));
                    }
                } catch {}
                setScanProgress(Math.round(((i + 1) / MARKETS.length) * 100));
            }

            ws.close();
            wsRef.current = null;

            scanResults.sort((a, b) => {
                if (a.signal === 'NEUTRAL' && b.signal !== 'NEUTRAL') return 1;
                if (b.signal === 'NEUTRAL' && a.signal !== 'NEUTRAL') return -1;
                return b.confidence - a.confidence;
            });

            setResults(scanResults);
            setLastScan(new Date());
            setCountdown(SCAN_INTERVAL / 1000);
        } catch (err: any) {
            setError(err?.message ?? 'Scan failed');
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
        countdownRef.current = setInterval(() => {
            setCountdown(prev => (prev > 0 ? prev - 1 : 0));
        }, 1000);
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
            const newX = dragStart.current.px + (e.clientX - dragStart.current.mx);
            const newY = dragStart.current.py + (e.clientY - dragStart.current.my);
            const panelW = panelRef.current?.offsetWidth ?? 400;
            const panelH = panelRef.current?.offsetHeight ?? 500;
            setPosition({
                x: Math.max(0, Math.min(newX, window.innerWidth - panelW)),
                y: Math.max(0, Math.min(newY, window.innerHeight - panelH)),
            });
        };
        const onUp = () => { setIsDragging(false); dragStart.current = null; };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
    }, [isDragging]);

    const bestTrade = results.find(r => r.signal !== 'NEUTRAL');

    return (
        <>
            <button
                className={`ai-scanner__fab ${isOpen ? 'ai-scanner__fab--active' : ''} ${isScanning ? 'ai-scanner__fab--scanning' : ''}`}
                onClick={() => setIsOpen(v => !v)}
                title='AI Market Scanner'
            >
                <span className='ai-scanner__fab-icon'>
                    <svg viewBox='0 0 24 24' fill='none' width='22' height='22'>
                        <circle cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='1.5' />
                        <circle cx='12' cy='12' r='3' fill='currentColor' />
                        <path d='M12 2v3M12 19v3M2 12h3M19 12h3' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' />
                        <path d='M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' />
                    </svg>
                </span>
                <span className='ai-scanner__fab-label'>AI Scanner</span>
                {isScanning && <span className='ai-scanner__fab-pulse' />}
            </button>

            {isOpen && (
                <div
                    ref={panelRef}
                    className={`ai-scanner__panel ${minimized ? 'ai-scanner__panel--minimized' : ''} ${isDragging ? 'ai-scanner__panel--dragging' : ''}`}
                    style={{ left: position.x, top: position.y }}
                >
                    <div className='ai-scanner__header' onMouseDown={onHeaderMouseDown}>
                        <div className='ai-scanner__header-left'>
                            <span className='ai-scanner__header-icon'>
                                <svg viewBox='0 0 24 24' fill='none' width='16' height='16'>
                                    <circle cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='1.5' />
                                    <circle cx='12' cy='12' r='3' fill='currentColor' />
                                    <path d='M12 2v3M12 19v3M2 12h3M19 12h3' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' />
                                </svg>
                            </span>
                            <span className='ai-scanner__header-title'>AI Market Scanner</span>
                            {isScanning && (
                                <span className='ai-scanner__scanning-badge'>
                                    <span className='ai-scanner__scanning-dot' />
                                    Scanning…
                                </span>
                            )}
                        </div>
                        <div className='ai-scanner__header-actions'>
                            <button
                                className='ai-scanner__header-btn'
                                onClick={() => runScan()}
                                title='Refresh scan'
                                disabled={isScanning}
                            >
                                <svg viewBox='0 0 24 24' fill='none' width='14' height='14'>
                                    <path d='M1 4v6h6' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'/>
                                    <path d='M3.51 15a9 9 0 1 0 .49-3' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'/>
                                </svg>
                            </button>
                            <button
                                className='ai-scanner__header-btn'
                                onClick={() => setMinimized(v => !v)}
                                title={minimized ? 'Expand' : 'Minimize'}
                            >
                                {minimized ? (
                                    <svg viewBox='0 0 24 24' fill='none' width='14' height='14'><path d='M5 15l7-7 7 7' stroke='currentColor' strokeWidth='2' strokeLinecap='round'/></svg>
                                ) : (
                                    <svg viewBox='0 0 24 24' fill='none' width='14' height='14'><path d='M19 9l-7 7-7-7' stroke='currentColor' strokeWidth='2' strokeLinecap='round'/></svg>
                                )}
                            </button>
                            <button
                                className='ai-scanner__header-btn ai-scanner__header-btn--close'
                                onClick={() => setIsOpen(false)}
                                title='Close'
                            >
                                <svg viewBox='0 0 24 24' fill='none' width='14' height='14'>
                                    <path d='M18 6L6 18M6 6l12 12' stroke='currentColor' strokeWidth='2' strokeLinecap='round'/>
                                </svg>
                            </button>
                        </div>
                    </div>

                    {!minimized && (
                        <div className='ai-scanner__body'>
                            {isScanning && results.length === 0 ? (
                                <div className='ai-scanner__loading'>
                                    <div className='ai-scanner__radar'>
                                        <div className='ai-scanner__radar-sweep' />
                                        {MARKETS.map((m, i) => (
                                            <div
                                                key={m.symbol}
                                                className='ai-scanner__radar-dot'
                                                style={{
                                                    left: `${50 + 38 * Math.cos((i / MARKETS.length) * 2 * Math.PI - Math.PI / 2)}%`,
                                                    top: `${50 + 38 * Math.sin((i / MARKETS.length) * 2 * Math.PI - Math.PI / 2)}%`,
                                                }}
                                            />
                                        ))}
                                    </div>
                                    <p className='ai-scanner__loading-text'>
                                        Scanning {MARKETS.length} volatility markets…
                                    </p>
                                    <div className='ai-scanner__progress-bar'>
                                        <div className='ai-scanner__progress-fill' style={{ width: `${scanProgress}%` }} />
                                    </div>
                                    <p className='ai-scanner__progress-pct'>{scanProgress}%</p>
                                </div>
                            ) : error ? (
                                <div className='ai-scanner__error'>
                                    <span>⚠️ {error}</span>
                                    <button className='ai-scanner__retry-btn' onClick={() => runScan()}>Retry</button>
                                </div>
                            ) : results.length > 0 ? (
                                <>
                                    {bestTrade && (
                                        <div className={`ai-scanner__best-trade ai-scanner__best-trade--${bestTrade.signal.toLowerCase()}`}>
                                            <div className='ai-scanner__best-trade-label'>
                                                <svg viewBox='0 0 24 24' fill='none' width='14' height='14'>
                                                    <polygon points='12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26' fill='currentColor'/>
                                                </svg>
                                                Best Signal
                                            </div>
                                            <div className='ai-scanner__best-trade-info'>
                                                <span className='ai-scanner__best-trade-name'>{bestTrade.name}</span>
                                                <span className={`ai-scanner__signal ai-scanner__signal--${bestTrade.signal.toLowerCase()}`}>
                                                    {bestTrade.signal === 'RISE' ? '▲' : '▼'} {bestTrade.signal}
                                                </span>
                                                <span className='ai-scanner__best-trade-conf'>{bestTrade.confidence}% confidence</span>
                                            </div>
                                            <div className='ai-scanner__best-trade-meta'>
                                                RSI: <strong>{bestTrade.rsi}</strong>
                                                &nbsp;·&nbsp;
                                                Change: <strong className={bestTrade.change >= 0 ? 'pos' : 'neg'}>
                                                    {bestTrade.change >= 0 ? '+' : ''}{bestTrade.change}%
                                                </strong>
                                            </div>
                                        </div>
                                    )}

                                    <div className='ai-scanner__table'>
                                        <div className='ai-scanner__table-head'>
                                            <span>Market</span>
                                            <span>Signal</span>
                                            <span>Conf.</span>
                                            <span>RSI</span>
                                            <span>Chg%</span>
                                        </div>
                                        {results.map(r => (
                                            <div
                                                key={r.symbol}
                                                className={`ai-scanner__table-row ${r.symbol === bestTrade?.symbol ? 'ai-scanner__table-row--best' : ''}`}
                                            >
                                                <span className='ai-scanner__table-mkt'>
                                                    <span className='ai-scanner__mkt-dot' />
                                                    {r.short}
                                                </span>
                                                <span className={`ai-scanner__table-signal ai-scanner__signal--${r.signal.toLowerCase()}`}>
                                                    {r.signal === 'RISE' ? '▲' : r.signal === 'FALL' ? '▼' : '–'} {r.signal}
                                                </span>
                                                <span className='ai-scanner__table-conf'>
                                                    <span
                                                        className={`ai-scanner__conf-bar ai-scanner__conf-bar--${r.signal.toLowerCase()}`}
                                                        style={{ width: `${r.confidence}%` }}
                                                    />
                                                    <span className='ai-scanner__conf-val'>{r.confidence}%</span>
                                                </span>
                                                <span className={`ai-scanner__table-rsi ${r.rsi < 35 ? 'pos' : r.rsi > 65 ? 'neg' : ''}`}>
                                                    {r.rsi}
                                                </span>
                                                <span className={`ai-scanner__table-chg ${r.change >= 0 ? 'pos' : 'neg'}`}>
                                                    {r.change >= 0 ? '+' : ''}{r.change}%
                                                </span>
                                            </div>
                                        ))}
                                    </div>

                                    <div className='ai-scanner__footer'>
                                        <span className='ai-scanner__last-scan'>
                                            Last scan: {lastScan?.toLocaleTimeString()}
                                        </span>
                                        {!isScanning && countdown > 0 && (
                                            <span className='ai-scanner__next-scan'>
                                                Next in {countdown}s
                                                <span className='ai-scanner__cd-bar'>
                                                    <span style={{ width: `${(1 - countdown / (SCAN_INTERVAL / 1000)) * 100}%` }} />
                                                </span>
                                            </span>
                                        )}
                                        {isScanning && (
                                            <span className='ai-scanner__scanning-badge'>
                                                <span className='ai-scanner__scanning-dot' />
                                                Refreshing…
                                            </span>
                                        )}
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
