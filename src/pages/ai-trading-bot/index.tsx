import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getAppId, getSocketURL, standalone_routes } from '@/components/shared';
import './ai-trading-bot.scss';

// ─── Types ────────────────────────────────────────────────────────────────────
type BotStatus = 'idle' | 'connecting' | 'ready' | 'running' | 'stopped';
type TradeDir  = 'EVEN' | 'ODD';

interface Analysis {
    ticks:      number;
    evenCount:  number;
    oddCount:   number;
    over4Count: number;
    evenPct:    number;
    oddPct:     number;
    over4Pct:   number;
    under5Pct:  number;
    evenScore:  number;
    oddScore:   number;
    signal:     TradeDir;
    confidence: number;
    lastDigit:  number;
}

interface TradeRecord {
    id:        string;
    time:      string;
    direction: TradeDir;
    stake:     number;
    result:    'WIN' | 'LOSS' | 'PENDING';
    pnl:       number;
    digit:     number;
}

// ─── Markets ──────────────────────────────────────────────────────────────────
const MARKETS = [
    { symbol: 'R_10',    name: 'Volatility 10' },
    { symbol: 'R_25',    name: 'Volatility 25' },
    { symbol: 'R_50',    name: 'Volatility 50' },
    { symbol: 'R_75',    name: 'Volatility 75' },
    { symbol: 'R_100',   name: 'Volatility 100' },
    { symbol: '1HZ10V',  name: 'Volatility 10 (1s)' },
    { symbol: '1HZ25V',  name: 'Volatility 25 (1s)' },
    { symbol: '1HZ50V',  name: 'Volatility 50 (1s)' },
    { symbol: '1HZ75V',  name: 'Volatility 75 (1s)' },
    { symbol: '1HZ100V', name: 'Volatility 100 (1s)' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getLastDigit(price: number): number {
    const s = price.toFixed(10);
    for (let i = s.length - 1; i >= 0; i--) {
        if (s[i] >= '0' && s[i] <= '9') return parseInt(s[i]);
    }
    return 0;
}

function computeAnalysis(buf: number[]): Analysis {
    const n = buf.length;
    if (n === 0) return {
        ticks: 0, evenCount: 0, oddCount: 0, over4Count: 0,
        evenPct: 50, oddPct: 50, over4Pct: 50, under5Pct: 50,
        evenScore: 100, oddScore: 100, signal: 'EVEN', confidence: 50, lastDigit: 0,
    };
    let evenCount = 0, over4Count = 0;
    buf.forEach(d => {
        if (d % 2 === 0) evenCount++;
        if (d > 4) over4Count++;
    });
    const oddCount   = n - evenCount;
    const evenPct    = Math.round((evenCount / n) * 100);
    const oddPct     = 100 - evenPct;
    const over4Pct   = Math.round((over4Count / n) * 100);
    const under5Pct  = 100 - over4Pct;
    const evenScore  = evenPct + under5Pct;
    const oddScore   = oddPct  + over4Pct;
    const signal     = evenScore >= oddScore ? 'EVEN' : 'ODD';
    const maxScore   = Math.max(evenScore, oddScore);
    const confidence = Math.min(99, Math.round(50 + (maxScore - 100) * 0.6));
    return {
        ticks: n, evenCount, oddCount, over4Count,
        evenPct, oddPct, over4Pct, under5Pct,
        evenScore, oddScore, signal, confidence,
        lastDigit: buf[buf.length - 1] ?? 0,
    };
}

function now(): string {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// ─── Component ────────────────────────────────────────────────────────────────
const AITradingBot: React.FC = () => {
    // Config state
    const [market,      setMarket]      = useState('R_100');
    const [stakeInput,  setStakeInput]  = useState('1.00');
    const [tpInput,     setTpInput]     = useState('10');
    const [slInput,     setSlInput]     = useState('20');
    const [periodInput, setPeriodInput] = useState('20');
    const [minConfidence, setMinConfidence] = useState('55');

    // Runtime state
    const [status,      setStatus]      = useState<BotStatus>('idle');
    const [analysis,    setAnalysis]    = useState<Analysis | null>(null);
    const [digits,      setDigits]      = useState<number[]>([]);
    const [trades,      setTrades]      = useState<TradeRecord[]>([]);
    const [totalPnL,    setTotalPnL]    = useState(0);
    const [wins,        setWins]        = useState(0);
    const [losses,      setLosses]      = useState(0);
    const [currency,    setCurrency]    = useState('USD');
    const [balance,     setBalance]     = useState<number | null>(null);
    const [logs,        setLogs]        = useState<string[]>([]);
    const [authError,   setAuthError]   = useState<string | null>(null);
    const [activeContractDisplay, setActiveContractDisplay] = useState<string | null>(null);

    // Refs (avoid stale closures)
    const wsRef             = useRef<WebSocket | null>(null);
    const runningRef        = useRef(false);
    const activeContractRef = useRef<string | null>(null);
    const pnlRef            = useRef(0);
    const winsRef           = useRef(0);
    const lossesRef         = useRef(0);
    const digitBufRef       = useRef<number[]>([]);
    const reqIdRef          = useRef(100);
    const pendingBuyRef     = useRef(false);
    const logsRef           = useRef<string[]>([]);
    const marketRef         = useRef('R_100');
    const stakeRef          = useRef(1.0);
    const tpRef             = useRef(10);
    const slRef             = useRef(20);
    const periodRef         = useRef(20);
    const minConfRef        = useRef(55);
    const currencyRef       = useRef('USD');

    const logRef = useRef<HTMLDivElement>(null);

    const addLog = useCallback((msg: string) => {
        const entry = `[${now()}] ${msg}`;
        logsRef.current = [entry, ...logsRef.current].slice(0, 80);
        setLogs([...logsRef.current]);
    }, []);

    // ── WebSocket helpers ─────────────────────────────────────────────────────
    const sendWS = useCallback((payload: object) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify(payload));
        }
    }, []);

    const nextId = () => { reqIdRef.current += 1; return reqIdRef.current; };

    // ── Analysis on every new digit ───────────────────────────────────────────
    const onNewDigit = useCallback((digit: number) => {
        const period = periodRef.current;
        const buf = [...digitBufRef.current, digit].slice(-Math.max(period, 50));
        digitBufRef.current = buf;
        setDigits([...buf]);

        const slice = buf.slice(-period);
        const ana = computeAnalysis(slice);
        setAnalysis(ana);

        // Auto-trade if bot is running and no active contract
        if (!runningRef.current) return;
        if (activeContractRef.current) return;
        if (pendingBuyRef.current) return;
        if (ana.confidence < minConfRef.current) return;

        // Sufficient confidence → place trade
        placeTrade(ana.signal);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Place a trade ─────────────────────────────────────────────────────────
    const placeTrade = useCallback((direction: TradeDir) => {
        if (pendingBuyRef.current || activeContractRef.current) return;
        pendingBuyRef.current = true;

        const id = nextId();
        const contractType = direction === 'EVEN' ? 'DIGITEVEN' : 'DIGITODD';
        const stake = stakeRef.current;
        addLog(`📤 Requesting ${direction} proposal — stake ${stake} ${currencyRef.current}`);

        sendWS({
            proposal: 1,
            amount: stake,
            basis: 'stake',
            contract_type: contractType,
            currency: currencyRef.current,
            duration: 1,
            duration_unit: 't',
            symbol: marketRef.current,
            req_id: id,
        });
    }, [addLog, sendWS]);

    // ── Handle WebSocket messages ─────────────────────────────────────────────
    const handleMessage = useCallback((raw: string) => {
        let data: any;
        try { data = JSON.parse(raw); } catch { return; }

        const type = data.msg_type;

        // Authorization response
        if (type === 'authorize') {
            if (data.error) {
                setAuthError(data.error.message || 'Authorization failed');
                setStatus('idle');
                addLog(`❌ Auth error: ${data.error.message}`);
                return;
            }
            const acc = data.authorize;
            setCurrency(acc.currency);
            currencyRef.current = acc.currency;
            setBalance(acc.balance);
            setStatus('ready');
            addLog(`✅ Authorized: ${acc.loginid} | Balance: ${acc.balance} ${acc.currency}`);

            // Subscribe to ticks with history
            sendWS({
                ticks_history: marketRef.current,
                count: 100,
                end: 'latest',
                style: 'ticks',
                subscribe: 1,
                req_id: nextId(),
            });
        }

        // Balance update
        if (type === 'balance') {
            const bal = data.balance?.balance;
            if (bal != null) setBalance(Number(bal));
        }

        // Tick history (initial load)
        if (type === 'history' && data.history?.prices) {
            const prices = (data.history.prices as number[]).map(Number);
            const digs = prices.map(getLastDigit);
            digitBufRef.current = digs.slice(-100);
            setDigits([...digitBufRef.current]);
            const slice = digitBufRef.current.slice(-periodRef.current);
            setAnalysis(computeAnalysis(slice));
            addLog(`📊 Loaded ${digs.length} historical ticks — ready`);
        }

        // Live tick
        if (type === 'tick' && data.tick?.quote != null) {
            const digit = getLastDigit(Number(data.tick.quote));
            onNewDigit(digit);
        }

        // Proposal response
        if (type === 'proposal' && data.proposal && !data.error) {
            const id = data.proposal.id;
            const price = data.proposal.ask_price;
            addLog(`📋 Proposal received — buying at ${price} ${currencyRef.current}`);

            sendWS({
                buy: id,
                price: stakeRef.current,
                req_id: nextId(),
            });
        }

        // Proposal error
        if (type === 'proposal' && data.error) {
            pendingBuyRef.current = false;
            addLog(`⚠️ Proposal error: ${data.error.message}`);
        }

        // Buy response
        if (type === 'buy' && data.buy) {
            const contractId = String(data.buy.contract_id);
            activeContractRef.current = contractId;
            pendingBuyRef.current = false;
            setActiveContractDisplay(contractId);
            addLog(`🟢 Trade placed! Contract #${contractId}`);

            // Subscribe to contract result
            sendWS({
                proposal_open_contract: 1,
                contract_id: data.buy.contract_id,
                subscribe: 1,
                req_id: nextId(),
            });
        }

        // Buy error
        if (type === 'buy' && data.error) {
            pendingBuyRef.current = false;
            activeContractRef.current = null;
            setActiveContractDisplay(null);
            addLog(`❌ Buy error: ${data.error.message}`);
        }

        // Contract result (proposal_open_contract)
        if (type === 'proposal_open_contract' && data.proposal_open_contract) {
            const poc = data.proposal_open_contract;
            if (poc.is_sold) {
                const profit = Number(poc.profit ?? 0);
                const isWin  = profit > 0;
                const direction: TradeDir = poc.contract_type === 'DIGITEVEN' ? 'EVEN' : 'ODD';
                const lastDigitResult = poc.entry_spot
                    ? getLastDigit(Number(poc.exit_tick ?? poc.entry_spot))
                    : 0;

                pnlRef.current   += profit;
                if (isWin) { winsRef.current++; setWins(w => w + 1); }
                else       { lossesRef.current++; setLosses(l => l + 1); }
                setTotalPnL(parseFloat(pnlRef.current.toFixed(2)));
                setBalance(b => b != null ? parseFloat((b + profit).toFixed(2)) : b);

                const record: TradeRecord = {
                    id:        poc.contract_id,
                    time:      now(),
                    direction,
                    stake:     stakeRef.current,
                    result:    isWin ? 'WIN' : 'LOSS',
                    pnl:       parseFloat(profit.toFixed(2)),
                    digit:     lastDigitResult,
                };
                setTrades(prev => [record, ...prev].slice(0, 50));
                addLog(`${isWin ? '✅' : '❌'} ${direction} contract settled — PnL: ${profit > 0 ? '+' : ''}${profit.toFixed(2)} ${currencyRef.current} | Total: ${pnlRef.current.toFixed(2)}`);

                activeContractRef.current = null;
                setActiveContractDisplay(null);

                // Check Take Profit / Stop Loss
                if (pnlRef.current >= tpRef.current) {
                    addLog(`🏆 Take Profit reached (${pnlRef.current.toFixed(2)}) — Bot stopped`);
                    runningRef.current = false;
                    setStatus('stopped');
                    return;
                }
                if (pnlRef.current <= -slRef.current) {
                    addLog(`🛑 Stop Loss hit (${pnlRef.current.toFixed(2)}) — Bot stopped`);
                    runningRef.current = false;
                    setStatus('stopped');
                    return;
                }
            }
        }
    }, [addLog, onNewDigit, sendWS]);

    // ── Connect WebSocket ─────────────────────────────────────────────────────
    const connect = useCallback(() => {
        const token = localStorage.getItem('authToken');
        if (!token) {
            setAuthError('No auth token found. Please log in to Deriv first.');
            return;
        }
        setAuthError(null);
        setStatus('connecting');
        addLog('🔌 Connecting to Deriv WebSocket...');

        try {
            const server = getSocketURL().replace(/[^a-zA-Z0-9.-]/g, '');
            const appId  = (getAppId() ?? '36544').toString().replace(/\D/g, '');
            const ws = new WebSocket(`wss://${server}/websockets/v3?app_id=${appId}`);
            wsRef.current = ws;

            ws.onopen = () => {
                addLog('🔗 WebSocket connected — authorizing...');
                ws.send(JSON.stringify({ authorize: token, req_id: nextId() }));
                // Subscribe to balance updates
                ws.send(JSON.stringify({ balance: 1, subscribe: 1, req_id: nextId() }));
            };

            ws.onmessage = e => handleMessage(e.data);

            ws.onerror = () => {
                addLog('❌ WebSocket error');
                setStatus('idle');
            };

            ws.onclose = () => {
                addLog('🔌 WebSocket disconnected');
                if (runningRef.current) {
                    runningRef.current = false;
                    setStatus('stopped');
                }
            };
        } catch (e: any) {
            addLog(`❌ Connection failed: ${e?.message}`);
            setStatus('idle');
        }
    }, [addLog, handleMessage]);

    // ── Disconnect ────────────────────────────────────────────────────────────
    const disconnect = useCallback(() => {
        runningRef.current = false;
        wsRef.current?.close();
        wsRef.current = null;
        activeContractRef.current = null;
        pendingBuyRef.current = false;
        setActiveContractDisplay(null);
        setStatus('idle');
        addLog('⏹ Disconnected');
    }, [addLog]);

    // ── Start / Stop bot ──────────────────────────────────────────────────────
    const startBot = useCallback(() => {
        stakeRef.current    = parseFloat(stakeInput)  || 1;
        tpRef.current       = parseFloat(tpInput)     || 10;
        slRef.current       = parseFloat(slInput)     || 20;
        periodRef.current   = parseInt(periodInput)   || 20;
        minConfRef.current  = parseInt(minConfidence) || 55;
        pnlRef.current      = 0;
        winsRef.current     = 0;
        lossesRef.current   = 0;
        setTotalPnL(0);
        setWins(0);
        setLosses(0);
        setTrades([]);
        runningRef.current  = true;
        setStatus('running');
        addLog(`🤖 Bot STARTED — Stake: ${stakeRef.current} | TP: ${tpRef.current} | SL: ${slRef.current} | Period: ${periodRef.current} ticks | Min Confidence: ${minConfRef.current}%`);
    }, [addLog, stakeInput, tpInput, slInput, periodInput, minConfidence]);

    const stopBot = useCallback(() => {
        runningRef.current = false;
        setStatus('ready');
        addLog('⏸ Bot STOPPED manually');
    }, [addLog]);

    // ── Market change: re-subscribe ───────────────────────────────────────────
    const changeMarket = useCallback((sym: string) => {
        marketRef.current = sym;
        setMarket(sym);
        digitBufRef.current = [];
        setDigits([]);
        setAnalysis(null);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            addLog(`🔄 Switching to ${sym}...`);
            sendWS({
                ticks_history: sym,
                count: 100,
                end: 'latest',
                style: 'ticks',
                subscribe: 1,
                req_id: nextId(),
            });
        }
    }, [addLog, sendWS]);

    // ── Cleanup on unmount ────────────────────────────────────────────────────
    useEffect(() => {
        return () => {
            runningRef.current = false;
            wsRef.current?.close();
        };
    }, []);

    // ── Derived UI values ─────────────────────────────────────────────────────
    const isConnected  = status === 'ready' || status === 'running' || status === 'stopped';
    const isRunning    = status === 'running';
    const canStart     = isConnected && !isRunning;
    const canStop      = isRunning;
    const recentDigits = digits.slice(-30);

    const signalColor  = analysis?.signal === 'EVEN' ? 'blue' : 'purple';
    const winRate      = (wins + losses) > 0 ? Math.round((wins / (wins + losses)) * 100) : 0;

    return (
        <div className='aibot'>
            {/* ── Page Header ───────────────────────────────────────── */}
            <div className='aibot__header'>
                <div className='aibot__header-left'>
                    <div className='aibot__header-icon'>
                        <svg viewBox='0 0 24 24' fill='none' width='22' height='22'>
                            <circle cx='12' cy='8' r='4' stroke='currentColor' strokeWidth='1.5'/>
                            <path d='M4 20c0-4 3.582-7 8-7s8 3 8 7' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                            <path d='M19 3v4M17 5h4' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                        </svg>
                    </div>
                    <div>
                        <h1 className='aibot__title'>AI Trading Bot</h1>
                        <p className='aibot__subtitle'>Real-time Even/Odd &amp; Over/Under analysis with automated trading</p>
                    </div>
                </div>
                <div className='aibot__header-right'>
                    {balance != null && (
                        <div className='aibot__balance'>
                            <span className='aibot__balance-label'>Balance</span>
                            <span className='aibot__balance-val'>{balance.toFixed(2)} {currency}</span>
                        </div>
                    )}
                    <div className={`aibot__status-badge aibot__status-badge--${status}`}>
                        <span className='aibot__status-dot'/>
                        {status === 'idle'       ? 'Disconnected' :
                         status === 'connecting' ? 'Connecting…'  :
                         status === 'ready'      ? 'Ready'        :
                         status === 'running'    ? 'LIVE TRADING' : 'Stopped'}
                    </div>
                </div>
            </div>

            {/* ── Not-logged-in gate ─────────────────────────────── */}
            {!localStorage.getItem('authToken') && (
                <div className='aibot__login-gate'>
                    <div className='aibot__login-gate-inner'>
                        <div className='aibot__login-gate-icon'>
                            <svg viewBox='0 0 24 24' fill='none' width='28' height='28'>
                                <path d='M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' stroke='currentColor' strokeWidth='1.5' strokeLinejoin='round'/>
                                <path d='M9 12l2 2 4-4' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
                            </svg>
                        </div>
                        <div className='aibot__login-gate-text'>
                            <strong>Connect your Deriv account to start trading</strong>
                            <span>Authorize access with Read, Trade, Trading Information &amp; Payments scopes — both Demo and Real accounts will be available.</span>
                        </div>
                        <a className='aibot__login-gate-btn' href={standalone_routes.connect_account}>
                            <svg viewBox='0 0 24 24' fill='none' width='15' height='15'>
                                <path d='M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
                            </svg>
                            Connect with Deriv
                        </a>
                    </div>
                </div>
            )}

            {authError && (
                <div className='aibot__auth-error'>
                    <svg viewBox='0 0 24 24' fill='none' width='16' height='16'>
                        <circle cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='1.5'/>
                        <path d='M12 8v4M12 16h.01' stroke='currentColor' strokeWidth='2' strokeLinecap='round'/>
                    </svg>
                    {authError}
                </div>
            )}

            <div className='aibot__body'>

                {/* ── Left: Configuration ───────────────────────── */}
                <div className='aibot__sidebar'>
                    <div className='aibot__card'>
                        <div className='aibot__card-title'>
                            <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                                <path d='M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5' stroke='currentColor' strokeWidth='1.5' strokeLinejoin='round'/>
                            </svg>
                            Market
                        </div>
                        <select
                            className='aibot__select'
                            value={market}
                            onChange={e => changeMarket(e.target.value)}
                            disabled={isRunning}
                        >
                            {MARKETS.map(m => (
                                <option key={m.symbol} value={m.symbol}>{m.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className='aibot__card'>
                        <div className='aibot__card-title'>
                            <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                                <path d='M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                            </svg>
                            Risk Management
                        </div>
                        <div className='aibot__field'>
                            <label>Stake ({currency})</label>
                            <input
                                type='number'
                                className='aibot__input'
                                value={stakeInput}
                                onChange={e => setStakeInput(e.target.value)}
                                min='0.35'
                                step='0.1'
                                disabled={isRunning}
                            />
                        </div>
                        <div className='aibot__field'>
                            <label>Take Profit ({currency})</label>
                            <input
                                type='number'
                                className='aibot__input'
                                value={tpInput}
                                onChange={e => setTpInput(e.target.value)}
                                min='0.1'
                                step='1'
                                disabled={isRunning}
                            />
                        </div>
                        <div className='aibot__field'>
                            <label>Stop Loss ({currency})</label>
                            <input
                                type='number'
                                className='aibot__input'
                                value={slInput}
                                onChange={e => setSlInput(e.target.value)}
                                min='0.1'
                                step='1'
                                disabled={isRunning}
                            />
                        </div>
                    </div>

                    <div className='aibot__card'>
                        <div className='aibot__card-title'>
                            <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                                <path d='M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z' stroke='currentColor' strokeWidth='1.5' strokeLinejoin='round'/>
                                <path d='M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' stroke='currentColor' strokeWidth='1.5' strokeLinejoin='round'/>
                            </svg>
                            Analysis Settings
                        </div>
                        <div className='aibot__field'>
                            <label>Tick Period (ticks)</label>
                            <input
                                type='number'
                                className='aibot__input'
                                value={periodInput}
                                onChange={e => setPeriodInput(e.target.value)}
                                min='5'
                                max='100'
                                step='5'
                                disabled={isRunning}
                            />
                        </div>
                        <div className='aibot__field'>
                            <label>Min Confidence (%)</label>
                            <input
                                type='number'
                                className='aibot__input'
                                value={minConfidence}
                                onChange={e => setMinConfidence(e.target.value)}
                                min='50'
                                max='99'
                                step='1'
                                disabled={isRunning}
                            />
                        </div>
                    </div>

                    {/* Connection + Start/Stop buttons */}
                    <div className='aibot__controls'>
                        {!isConnected ? (
                            <button
                                className='aibot__btn aibot__btn--connect'
                                onClick={connect}
                                disabled={status === 'connecting'}
                            >
                                {status === 'connecting' ? (
                                    <><span className='aibot__spin'/>Connecting…</>
                                ) : (
                                    <><svg viewBox='0 0 24 24' fill='none' width='14' height='14'><path d='M5 12.55a11 11 0 0 1 14.08 0' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/><path d='M1.42 9a16 16 0 0 1 21.16 0' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/><path d='M8.53 16.11a6 6 0 0 1 6.95 0' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/><circle cx='12' cy='20' r='1' fill='currentColor'/></svg>Connect</>
                                )}
                            </button>
                        ) : (
                            <>
                                {canStart && (
                                    <button className='aibot__btn aibot__btn--start' onClick={startBot}>
                                        <svg viewBox='0 0 24 24' fill='none' width='14' height='14'>
                                            <polygon points='5,3 19,12 5,21' fill='currentColor'/>
                                        </svg>
                                        Start Bot
                                    </button>
                                )}
                                {canStop && (
                                    <button className='aibot__btn aibot__btn--stop' onClick={stopBot}>
                                        <svg viewBox='0 0 24 24' fill='none' width='14' height='14'>
                                            <rect x='4' y='4' width='16' height='16' rx='2' fill='currentColor'/>
                                        </svg>
                                        Stop Bot
                                    </button>
                                )}
                                <button className='aibot__btn aibot__btn--disconnect' onClick={disconnect}>
                                    Disconnect
                                </button>
                            </>
                        )}
                    </div>

                    {/* P&L summary */}
                    {(wins + losses) > 0 && (
                        <div className='aibot__summary'>
                            <div className={`aibot__pnl ${totalPnL >= 0 ? 'aibot__pnl--pos' : 'aibot__pnl--neg'}`}>
                                <span className='aibot__pnl-label'>Total P&amp;L</span>
                                <span className='aibot__pnl-val'>{totalPnL >= 0 ? '+' : ''}{totalPnL.toFixed(2)} {currency}</span>
                            </div>
                            <div className='aibot__stats-row'>
                                <div className='aibot__stat'>
                                    <span className='aibot__stat-val aibot__stat-val--win'>{wins}</span>
                                    <span className='aibot__stat-lbl'>Wins</span>
                                </div>
                                <div className='aibot__stat'>
                                    <span className='aibot__stat-val aibot__stat-val--loss'>{losses}</span>
                                    <span className='aibot__stat-lbl'>Losses</span>
                                </div>
                                <div className='aibot__stat'>
                                    <span className='aibot__stat-val'>{winRate}%</span>
                                    <span className='aibot__stat-lbl'>Win Rate</span>
                                </div>
                            </div>
                            <div className='aibot__risk-bars'>
                                <div className='aibot__risk-bar'>
                                    <span>TP</span>
                                    <div className='aibot__risk-track'>
                                        <div className='aibot__risk-fill aibot__risk-fill--tp' style={{ width: `${Math.min(100, (totalPnL / parseFloat(tpInput || '10')) * 100)}%` }}/>
                                    </div>
                                    <span>{tpInput}</span>
                                </div>
                                <div className='aibot__risk-bar'>
                                    <span>SL</span>
                                    <div className='aibot__risk-track'>
                                        <div className='aibot__risk-fill aibot__risk-fill--sl' style={{ width: `${Math.min(100, (-totalPnL / parseFloat(slInput || '20')) * 100)}%` }}/>
                                    </div>
                                    <span>{slInput}</span>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* ── Center: Analysis ──────────────────────────── */}
                <div className='aibot__main'>

                    {/* Live digit strip */}
                    <div className='aibot__card'>
                        <div className='aibot__card-title'>
                            <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                                <polyline points='22 12 18 12 15 21 9 3 6 12 2 12' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
                            </svg>
                            Live Tick Stream
                            {analysis && (
                                <span className='aibot__card-sub'>
                                    Last digit: <strong>{analysis.lastDigit}</strong> · {digits.length} ticks
                                </span>
                            )}
                        </div>
                        <div className='aibot__digits'>
                            {recentDigits.length === 0 ? (
                                <span className='aibot__digits-empty'>Waiting for ticks…</span>
                            ) : (
                                recentDigits.map((d, i) => {
                                    const isLast = i === recentDigits.length - 1;
                                    const isEven = d % 2 === 0;
                                    return (
                                        <div
                                            key={i}
                                            className={`aibot__digit ${isEven ? 'aibot__digit--even' : 'aibot__digit--odd'} ${isLast ? 'aibot__digit--last' : ''}`}
                                        >
                                            {d}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>

                    {/* Even / Odd Analysis */}
                    <div className='aibot__card'>
                        <div className='aibot__card-title'>
                            <span>◑</span>
                            Even / Odd Analysis
                            {analysis && <span className='aibot__card-sub'>{analysis.ticks} ticks</span>}
                        </div>
                        {analysis ? (
                            <>
                                <div className='aibot__eo-bars'>
                                    <div className='aibot__eo-row'>
                                        <span className='aibot__eo-lbl aibot__eo-lbl--even'>EVEN</span>
                                        <div className='aibot__eo-track'>
                                            <div className='aibot__eo-fill aibot__eo-fill--even' style={{ width: `${analysis.evenPct}%` }}/>
                                        </div>
                                        <span className='aibot__eo-val'>{analysis.evenCount} <em>{analysis.evenPct}%</em></span>
                                    </div>
                                    <div className='aibot__eo-row'>
                                        <span className='aibot__eo-lbl aibot__eo-lbl--odd'>ODD</span>
                                        <div className='aibot__eo-track'>
                                            <div className='aibot__eo-fill aibot__eo-fill--odd' style={{ width: `${analysis.oddPct}%` }}/>
                                        </div>
                                        <span className='aibot__eo-val'>{analysis.oddCount} <em>{analysis.oddPct}%</em></span>
                                    </div>
                                </div>
                            </>
                        ) : (
                            <div className='aibot__placeholder'>Waiting for data…</div>
                        )}
                    </div>

                    {/* Over / Under Analysis */}
                    <div className='aibot__card'>
                        <div className='aibot__card-title'>
                            <span>⬆</span>
                            Over 4 / Under 5 Analysis
                            {analysis && <span className='aibot__card-sub'>Barrier: 4</span>}
                        </div>
                        {analysis ? (
                            <div className='aibot__eo-bars'>
                                <div className='aibot__eo-row'>
                                    <span className='aibot__eo-lbl aibot__eo-lbl--over'>OVER 4</span>
                                    <div className='aibot__eo-track'>
                                        <div className='aibot__eo-fill aibot__eo-fill--over' style={{ width: `${analysis.over4Pct}%` }}/>
                                    </div>
                                    <span className='aibot__eo-val'>{analysis.over4Count} <em>{analysis.over4Pct}%</em></span>
                                </div>
                                <div className='aibot__eo-row'>
                                    <span className='aibot__eo-lbl aibot__eo-lbl--under'>UNDER 5</span>
                                    <div className='aibot__eo-track'>
                                        <div className='aibot__eo-fill aibot__eo-fill--under' style={{ width: `${analysis.under5Pct}%` }}/>
                                    </div>
                                    <span className='aibot__eo-val'>{100 - analysis.over4Count} <em>{analysis.under5Pct}%</em></span>
                                </div>
                            </div>
                        ) : (
                            <div className='aibot__placeholder'>Waiting for data…</div>
                        )}
                    </div>

                    {/* AI Signal */}
                    {analysis && (
                        <div className={`aibot__signal-card aibot__signal-card--${signalColor}`}>
                            <div className='aibot__signal-left'>
                                <div className='aibot__signal-label'>AI SIGNAL</div>
                                <div className='aibot__signal-dir'>
                                    {analysis.signal === 'EVEN' ? '◑ EVEN' : '◐ ODD'}
                                </div>
                                <div className='aibot__signal-sub'>
                                    Even Score: {analysis.evenScore} · Odd Score: {analysis.oddScore}
                                </div>
                            </div>
                            <div className='aibot__signal-right'>
                                <div className='aibot__conf-ring'>
                                    <svg viewBox='0 0 36 36' width='80' height='80'>
                                        <circle cx='18' cy='18' r='15.9' fill='none' stroke='rgba(255,255,255,0.08)' strokeWidth='3'/>
                                        <circle
                                            cx='18' cy='18' r='15.9'
                                            fill='none'
                                            stroke='currentColor'
                                            strokeWidth='3'
                                            strokeDasharray={`${analysis.confidence} ${100 - analysis.confidence}`}
                                            strokeDashoffset='25'
                                            strokeLinecap='round'
                                        />
                                    </svg>
                                    <div className='aibot__conf-text'>
                                        <span className='aibot__conf-pct'>{analysis.confidence}%</span>
                                        <span className='aibot__conf-lbl'>conf</span>
                                    </div>
                                </div>
                                {analysis.confidence < parseInt(minConfidence) && (
                                    <div className='aibot__conf-warn'>Below threshold — waiting</div>
                                )}
                                {analysis.confidence >= parseInt(minConfidence) && isRunning && (
                                    <div className='aibot__conf-ok'>Signal active</div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Active contract */}
                    {activeContractDisplay && (
                        <div className='aibot__active-contract'>
                            <span className='aibot__active-dot'/>
                            Active Contract #{activeContractDisplay} — awaiting settlement…
                        </div>
                    )}
                </div>

                {/* ── Right: Activity Log + Trade History ──────── */}
                <div className='aibot__activity'>

                    {/* Trade History */}
                    <div className='aibot__card aibot__card--trades'>
                        <div className='aibot__card-title'>
                            <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                                <rect x='2' y='3' width='20' height='14' rx='2' stroke='currentColor' strokeWidth='1.5'/>
                                <path d='M8 21h8M12 17v4' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                            </svg>
                            Trade History
                            <span className='aibot__card-sub'>{trades.length} trades</span>
                        </div>
                        <div className='aibot__trades'>
                            {trades.length === 0 ? (
                                <div className='aibot__placeholder'>No trades yet</div>
                            ) : (
                                <div className='aibot__trades-thead'>
                                    <span>Time</span>
                                    <span>Dir</span>
                                    <span>Result</span>
                                    <span>P&amp;L</span>
                                </div>
                            )}
                            {trades.map(t => (
                                <div key={t.id} className={`aibot__trade-row ${t.result === 'WIN' ? 'aibot__trade-row--win' : 'aibot__trade-row--loss'}`}>
                                    <span className='aibot__tr-time'>{t.time}</span>
                                    <span className={`aibot__tr-dir aibot__tr-dir--${t.direction.toLowerCase()}`}>{t.direction}</span>
                                    <span className={`aibot__tr-result aibot__tr-result--${t.result.toLowerCase()}`}>{t.result}</span>
                                    <span className={`aibot__tr-pnl ${t.pnl >= 0 ? 'aibot__tr-pnl--pos' : 'aibot__tr-pnl--neg'}`}>
                                        {t.pnl >= 0 ? '+' : ''}{t.pnl.toFixed(2)}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Activity Log */}
                    <div className='aibot__card aibot__card--log'>
                        <div className='aibot__card-title'>
                            <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                                <path d='M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' stroke='currentColor' strokeWidth='1.5' strokeLinejoin='round'/>
                                <polyline points='14 2 14 8 20 8' stroke='currentColor' strokeWidth='1.5' strokeLinejoin='round'/>
                            </svg>
                            Activity Log
                        </div>
                        <div className='aibot__log' ref={logRef}>
                            {logs.length === 0 ? (
                                <div className='aibot__placeholder'>Click "Connect" to begin…</div>
                            ) : (
                                logs.map((l, i) => (
                                    <div key={i} className='aibot__log-entry'>{l}</div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AITradingBot;
