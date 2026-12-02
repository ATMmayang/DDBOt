import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getAppId, getSocketURL } from '@/components/shared';
import './api-token-connect.scss';

type ConnectState = 'idle' | 'verifying' | 'connected' | 'error';

type AccountInfo = {
    loginid: string;
    currency: string;
    balance: number;
    is_virtual: boolean;
};

const STORAGE_KEY = 'authToken';
const ACCOUNT_KEY = 'apiTokenAccount';

// ── Helpers ──────────────────────────────────────────────────────────────────
function saveToken(token: string, account: AccountInfo) {
    const clientAccount = {
        ...account,
        token,
    };

    localStorage.setItem(STORAGE_KEY, token);
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
    localStorage.setItem('active_loginid', account.loginid);
    localStorage.setItem('accountsList', JSON.stringify({ [account.loginid]: token }));
    localStorage.setItem('clientAccounts', JSON.stringify({ [account.loginid]: clientAccount }));
}

function clearToken() {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(ACCOUNT_KEY);
    localStorage.removeItem('active_loginid');
    localStorage.removeItem('accountsList');
    localStorage.removeItem('clientAccounts');
}

function getSavedAccount(): AccountInfo | null {
    try {
        const raw = localStorage.getItem(ACCOUNT_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

// ── Component ─────────────────────────────────────────────────────────────────
const ApiTokenConnect: React.FC = () => {
    const hasToken           = !!localStorage.getItem(STORAGE_KEY);
    const [state, setState]  = useState<ConnectState>(hasToken ? 'connected' : 'idle');
    const [token, setToken]  = useState('');
    const [showTok, setShow] = useState(false);
    const [errMsg, setErr]   = useState('');
    const [account, setAcc]  = useState<AccountInfo | null>(getSavedAccount);
    const wsRef              = useRef<WebSocket | null>(null);

    // Keep account info in sync (e.g. if another tab changes localStorage)
    useEffect(() => {
        if (state === 'connected' && !account) {
            setAcc(getSavedAccount());
        }
    }, [state, account]);

    // ── Paste ──────────────────────────────────────────────────────────────
    const handlePaste = useCallback(async () => {
        try {
            const text = await navigator.clipboard.readText();
            setToken(text.trim());
            setErr('');
        } catch { /* clipboard permission denied – user must type */ }
    }, []);

    // ── Connect ────────────────────────────────────────────────────────────
    const handleConnect = useCallback(() => {
        const t = token.trim();
        if (!t) { setErr('Please enter your API token.'); return; }

        setState('verifying');
        setErr('');
        wsRef.current?.close();

        const ws = new WebSocket(`wss://${getSocketURL()}/websockets/v3?app_id=${getAppId()}`);
        wsRef.current = ws;

        const timeout = setTimeout(() => {
            ws.close();
            setState('error');
            setErr('Connection timed out. Check your token and try again.');
        }, 12000);

        ws.onopen = () => { ws.send(JSON.stringify({ authorize: t })); };

        ws.onmessage = (evt) => {
            clearTimeout(timeout);
            ws.close();
            try {
                const data = JSON.parse(evt.data);
                if (data.msg_type !== 'authorize') return;
                if (data.error) {
                    setState('error');
                    setErr(data.error.message || 'Invalid API token.');
                    return;
                }
                const acc = data.authorize;
                const info: AccountInfo = {
                    loginid:    acc.loginid,
                    currency:   acc.currency,
                    balance:    acc.balance,
                    is_virtual: !!acc.is_virtual,
                };
                saveToken(t, info);
                setAcc(info);
                setState('connected');
                setToken('');
                setErr('');
            } catch { /* ignore */ }
        };

        ws.onerror = () => {
            clearTimeout(timeout);
            setState('error');
            setErr('Connection error. Please try again.');
        };
    }, [token]);

    // ── Disconnect ─────────────────────────────────────────────────────────
    const handleDisconnect = useCallback(() => {
        wsRef.current?.close();
        clearToken();
        setAcc(null);
        setToken('');
        setErr('');
        setState('idle');
    }, []);

    useEffect(() => () => { wsRef.current?.close(); }, []);

    // ─── Connected state ───────────────────────────────────────────────────
    if (state === 'connected' && account) {
        return (
            <div className='atc atc--connected'>
                <div className='atc__connected-left'>
                    <div className='atc__dot atc__dot--live'/>
                    <div className='atc__badge'>
                        {account.is_virtual ? '🎮 Demo' : '💰 Real'}
                    </div>
                    <div className='atc__account-info'>
                        <span className='atc__loginid'>{account.loginid}</span>
                        <span className='atc__balance'>{account.balance.toFixed(2)} {account.currency}</span>
                    </div>
                    <div className='atc__scope-badge'>Trade scope</div>
                </div>
                <button type='button' className='atc__disconnect' onClick={handleDisconnect}>
                    <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                        <path d='M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
                    </svg>
                    Disconnect
                </button>
            </div>
        );
    }

    // ─── Input state ───────────────────────────────────────────────────────
    return (
        <div className={`atc${state === 'error' ? ' atc--error' : ''}${state === 'verifying' ? ' atc--verifying' : ''}`}>
            <div className='atc__left'>
                <div className='atc__icon'>
                    <svg viewBox='0 0 24 24' fill='none' width='18' height='18'>
                        <rect x='3' y='11' width='18' height='11' rx='2' stroke='currentColor' strokeWidth='1.5'/>
                        <path d='M7 11V7a5 5 0 0 1 10 0v4' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                        <circle cx='12' cy='16' r='1.5' fill='currentColor'/>
                    </svg>
                </div>
                <span className='atc__label'>Connect via API Token</span>
            </div>

            <div className='atc__middle'>
                <div className={`atc__input-wrap${state === 'error' ? ' atc__input-wrap--error' : ''}`}>
                    <input
                        className='atc__input'
                        type={showTok ? 'text' : 'password'}
                        placeholder='Paste your Deriv API token (Trade scope)…'
                        value={token}
                        onChange={e => { setToken(e.target.value); setErr(''); if (state === 'error') setState('idle'); }}
                        onKeyDown={e => { if (e.key === 'Enter') handleConnect(); }}
                        disabled={state === 'verifying'}
                        autoComplete='off'
                        spellCheck={false}
                    />
                    <button type='button' className='atc__vis' onClick={() => setShow(v => !v)} tabIndex={-1}>
                        {showTok
                            ? <svg viewBox='0 0 24 24' fill='none' width='13' height='13'><path d='M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/><line x1='1' y1='1' x2='23' y2='23' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/></svg>
                            : <svg viewBox='0 0 24 24' fill='none' width='13' height='13'><path d='M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' stroke='currentColor' strokeWidth='1.5'/><circle cx='12' cy='12' r='3' stroke='currentColor' strokeWidth='1.5'/></svg>
                        }
                    </button>
                    <button type='button' className='atc__paste' onClick={handlePaste} disabled={state === 'verifying'}>
                        <svg viewBox='0 0 24 24' fill='none' width='12' height='12'><rect x='9' y='9' width='13' height='13' rx='2' stroke='currentColor' strokeWidth='1.5'/><path d='M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/></svg>
                        Paste
                    </button>
                </div>
                {errMsg && <span className='atc__error'>{errMsg}</span>}
            </div>

            <button
                type='button'
                className='atc__connect-btn'
                onClick={handleConnect}
                disabled={state === 'verifying' || !token.trim()}
            >
                {state === 'verifying' ? (
                    <><span className='atc__spin'/>Verifying…</>
                ) : (
                    <>
                        <svg viewBox='0 0 24 24' fill='none' width='14' height='14'>
                            <path d='M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
                        </svg>
                        Connect
                    </>
                )}
            </button>

            <a className='atc__help' href='https://app.deriv.com/account/api-token' target='_blank' rel='noopener noreferrer' title='Generate API token on Deriv'>
                <svg viewBox='0 0 24 24' fill='none' width='14' height='14'>
                    <circle cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='1.5'/>
                    <path d='M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                </svg>
            </a>
        </div>
    );
};

export default ApiTokenConnect;
