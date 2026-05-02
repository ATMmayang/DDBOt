import React, { useCallback, useRef, useState } from 'react';
import { generateOAuthURL, getAppId, getSocketURL, standalone_routes } from '@/components/shared';
import { handleOidcAuthFailure } from '@/utils/auth-utils';
import { requestOidcAuthentication } from '@deriv-com/auth-client';
import './connect-account.scss';

const SCOPES = [
    {
        key: 'read',
        icon: (
            <svg viewBox='0 0 24 24' fill='none' width='20' height='20'>
                <path d='M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' stroke='currentColor' strokeWidth='1.5' strokeLinejoin='round'/>
                <circle cx='12' cy='12' r='3' stroke='currentColor' strokeWidth='1.5'/>
            </svg>
        ),
        title: 'Read',
        description: 'View your account details, balances, and trading history',
    },
    {
        key: 'trade',
        icon: (
            <svg viewBox='0 0 24 24' fill='none' width='20' height='20'>
                <polyline points='22 7 13.5 15.5 8.5 10.5 2 17' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
                <polyline points='16 7 22 7 22 13' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
            </svg>
        ),
        title: 'Trade',
        description: 'Open, close and manage your trading positions',
    },
    {
        key: 'trading_information',
        icon: (
            <svg viewBox='0 0 24 24' fill='none' width='20' height='20'>
                <rect x='3' y='3' width='18' height='18' rx='2' stroke='currentColor' strokeWidth='1.5'/>
                <path d='M3 9h18M9 21V9' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
            </svg>
        ),
        title: 'Trading Information',
        description: 'Access contracts, profit & loss reports, and market data',
    },
    {
        key: 'payments',
        icon: (
            <svg viewBox='0 0 24 24' fill='none' width='20' height='20'>
                <rect x='1' y='4' width='22' height='16' rx='2' stroke='currentColor' strokeWidth='1.5'/>
                <path d='M1 10h22' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
            </svg>
        ),
        title: 'Payments',
        description: 'View deposit and withdrawal history',
    },
];

type Tab = 'oauth' | 'token';

const ConnectAccount: React.FC = () => {
    const [tab, setTab]               = useState<Tab>('oauth');
    const [isConnecting, setIsConnecting] = useState(false);

    // API Token state
    const [apiToken, setApiToken]     = useState('');
    const [showToken, setShowToken]   = useState(false);
    const [tokenState, setTokenState] = useState<'idle' | 'verifying' | 'success' | 'error'>('idle');
    const [tokenError, setTokenError] = useState('');
    const [accountInfo, setAccountInfo] = useState<{ loginid: string; currency: string; balance: number; fullname: string } | null>(null);
    const wsRef = useRef<WebSocket | null>(null);

    // Redirect if already logged in
    React.useEffect(() => {
        if (localStorage.getItem('authToken')) {
            window.location.replace(standalone_routes.ai_trading_bot);
        }
        return () => { wsRef.current?.close(); };
    }, []);

    // ── OAuth connect ────────────────────────────────────────────────────────
    const handleConnect = useCallback(async () => {
        setIsConnecting(true);
        try {
            await requestOidcAuthentication({
                redirectCallbackUri: `${window.location.origin}/callback`,
                state: { account: 'USD' },
            });
        } catch (err) {
            handleOidcAuthFailure(err);
            window.location.href = generateOAuthURL();
        }
    }, []);

    // ── Paste from clipboard ─────────────────────────────────────────────────
    const handlePaste = useCallback(async () => {
        try {
            const text = await navigator.clipboard.readText();
            setApiToken(text.trim());
            setTokenState('idle');
            setTokenError('');
        } catch {
            // clipboard not permitted — user must type
        }
    }, []);

    // ── Verify token via WebSocket authorize ─────────────────────────────────
    const handleTokenConnect = useCallback(() => {
        const token = apiToken.trim();
        if (!token) {
            setTokenError('Please enter your API token.');
            return;
        }

        setTokenState('verifying');
        setTokenError('');
        setAccountInfo(null);

        const url = `wss://${getSocketURL()}/websockets/v3?app_id=${getAppId()}`;
        const ws  = new WebSocket(url);
        wsRef.current = ws;

        const timer = setTimeout(() => {
            ws.close();
            setTokenState('error');
            setTokenError('Connection timed out. Please check your token and try again.');
        }, 12000);

        ws.onopen = () => {
            ws.send(JSON.stringify({ authorize: token }));
        };

        ws.onmessage = (evt) => {
            clearTimeout(timer);
            try {
                const data = JSON.parse(evt.data);
                if (data.msg_type === 'authorize') {
                    ws.close();
                    if (data.error) {
                        setTokenState('error');
                        setTokenError(data.error.message || 'Invalid API token.');
                        return;
                    }
                    const acc = data.authorize;
                    setAccountInfo({
                        loginid:  acc.loginid,
                        currency: acc.currency,
                        balance:  acc.balance,
                        fullname: acc.fullname || acc.email || acc.loginid,
                    });
                    // Store token and redirect
                    localStorage.setItem('authToken', token);
                    localStorage.setItem('clientAccounts', JSON.stringify({ [acc.loginid]: { token } }));
                    setTokenState('success');
                    setTimeout(() => {
                        window.location.replace(standalone_routes.ai_trading_bot);
                    }, 1200);
                }
            } catch { /* ignore */ }
        };

        ws.onerror = () => {
            clearTimeout(timer);
            setTokenState('error');
            setTokenError('Connection error. Please try again.');
        };
    }, [apiToken]);

    return (
        <div className='connect-acct'>
            <div className='connect-acct__glow'/>

            <div className='connect-acct__card'>
                {/* Logos */}
                <div className='connect-acct__logos'>
                    <div className='connect-acct__logo'>
                        <svg viewBox='0 0 40 40' width='36' height='36' fill='none'>
                            <circle cx='20' cy='20' r='19' stroke='rgba(99,179,237,0.4)' strokeWidth='1'/>
                            <path d='M20 10c-2.2 0-4 1.8-4 4s1.8 4 4 4 4-1.8 4-4-1.8-4-4-4zM12 28c0-4 3.6-7 8-7s8 3 8 7' stroke='#63b3ed' strokeWidth='1.5' strokeLinecap='round'/>
                            <path d='M28 10v5M25.5 12.5h5' stroke='#68d391' strokeWidth='1.5' strokeLinecap='round'/>
                        </svg>
                        <span>AI Bot</span>
                    </div>
                    <div className='connect-acct__connector'>
                        <div className='connect-acct__connector-line'/>
                        <div className='connect-acct__connector-dots'><span/><span/><span/></div>
                        <div className='connect-acct__connector-line'/>
                    </div>
                    <div className='connect-acct__logo connect-acct__logo--deriv'>
                        <svg viewBox='0 0 40 40' width='36' height='36' fill='none'>
                            <circle cx='20' cy='20' r='19' stroke='rgba(255,68,79,0.4)' strokeWidth='1'/>
                            <path d='M10 20c0-5.5 4.5-10 10-10s10 4.5 10 10-4.5 10-10 10' stroke='#ff444f' strokeWidth='1.5' strokeLinecap='round'/>
                            <path d='M14 20c0-3.3 2.7-6 6-6' stroke='#ff6b6b' strokeWidth='1.5' strokeLinecap='round'/>
                            <circle cx='20' cy='20' r='2' fill='#ff444f'/>
                        </svg>
                        <span>Deriv</span>
                    </div>
                </div>

                <h1 className='connect-acct__title'>Connect Your Deriv Account</h1>
                <p className='connect-acct__subtitle'>
                    Sign in via Deriv OAuth or paste your personal API token to start trading instantly.
                </p>

                {/* ── Tab switcher ───────────────────────────────────────── */}
                <div className='connect-acct__tabs'>
                    <button
                        className={`connect-acct__tab${tab === 'oauth' ? ' connect-acct__tab--active' : ''}`}
                        onClick={() => setTab('oauth')}
                    >
                        <svg viewBox='0 0 24 24' fill='none' width='14' height='14'>
                            <circle cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='1.5'/>
                            <path d='M12 8c-2.2 0-4 1.8-4 4s1.8 4 4 4 4-1.8 4-4-1.8-4-4-4z' stroke='currentColor' strokeWidth='1.5'/>
                            <path d='M4.93 4.93l14.14 14.14' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                        </svg>
                        Log In / Sign Up
                    </button>
                    <button
                        className={`connect-acct__tab${tab === 'token' ? ' connect-acct__tab--active' : ''}`}
                        onClick={() => { setTab('token'); setTokenState('idle'); setTokenError(''); }}
                    >
                        <svg viewBox='0 0 24 24' fill='none' width='14' height='14'>
                            <rect x='3' y='11' width='18' height='11' rx='2' stroke='currentColor' strokeWidth='1.5'/>
                            <path d='M7 11V7a5 5 0 0 1 10 0v4' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                            <circle cx='12' cy='16' r='1.5' fill='currentColor'/>
                        </svg>
                        API Token
                    </button>
                </div>

                {/* ── OAuth tab ─────────────────────────────────────────── */}
                {tab === 'oauth' && (
                    <>
                        <div className='connect-acct__account-types'>
                            <div className='connect-acct__account-type'>
                                <span className='connect-acct__account-type-icon'>🎮</span>
                                <div>
                                    <strong>Demo Account</strong>
                                    <span>Practice with virtual funds — no risk</span>
                                </div>
                            </div>
                            <div className='connect-acct__account-divider'>+</div>
                            <div className='connect-acct__account-type'>
                                <span className='connect-acct__account-type-icon'>💰</span>
                                <div>
                                    <strong>Real Account</strong>
                                    <span>Trade with real funds when ready</span>
                                </div>
                            </div>
                        </div>

                        <div className='connect-acct__section-label'>Permissions requested</div>
                        <div className='connect-acct__scopes'>
                            {SCOPES.map(s => (
                                <div key={s.key} className='connect-acct__scope'>
                                    <div className='connect-acct__scope-icon'>{s.icon}</div>
                                    <div className='connect-acct__scope-info'>
                                        <strong>{s.title}</strong>
                                        <span>{s.description}</span>
                                    </div>
                                    <div className='connect-acct__scope-check'>
                                        <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                                            <polyline points='20 6 9 17 4 12' stroke='currentColor' strokeWidth='2.5' strokeLinecap='round' strokeLinejoin='round'/>
                                        </svg>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <button className='connect-acct__btn' onClick={handleConnect} disabled={isConnecting}>
                            {isConnecting ? (
                                <><span className='connect-acct__spin'/>Redirecting to Deriv…</>
                            ) : (
                                <>
                                    <svg viewBox='0 0 24 24' fill='none' width='18' height='18'>
                                        <circle cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='1.5'/>
                                        <path d='M12 8c-2.2 0-4 1.8-4 4s1.8 4 4 4 4-1.8 4-4-1.8-4-4-4z' stroke='currentColor' strokeWidth='1.5'/>
                                        <path d='M4.93 4.93l14.14 14.14' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                                    </svg>
                                    Connect with Deriv
                                </>
                            )}
                        </button>

                        <div className='connect-acct__signup'>
                            Don't have an account?{' '}
                            <a href={standalone_routes.signup} target='_blank' rel='noopener noreferrer'>
                                Sign up free on Deriv
                            </a>
                        </div>
                    </>
                )}

                {/* ── API Token tab ─────────────────────────────────────── */}
                {tab === 'token' && (
                    <div className='connect-acct__token-panel'>
                        <div className='connect-acct__token-info'>
                            <svg viewBox='0 0 24 24' fill='none' width='14' height='14'>
                                <circle cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='1.5'/>
                                <path d='M12 8v4M12 16h.01' stroke='currentColor' strokeWidth='2' strokeLinecap='round'/>
                            </svg>
                            <span>
                                Generate an API token at{' '}
                                <a href='https://app.deriv.com/account/api-token' target='_blank' rel='noopener noreferrer'>
                                    app.deriv.com/account/api-token
                                </a>
                                {' '}with <strong>Read</strong>, <strong>Trade</strong>, <strong>Trading Information</strong> and <strong>Payments</strong> scopes enabled.
                            </span>
                        </div>

                        <label className='connect-acct__token-label'>Your Deriv API Token</label>
                        <div className={`connect-acct__token-input-wrap${tokenState === 'error' ? ' connect-acct__token-input-wrap--error' : ''}${tokenState === 'success' ? ' connect-acct__token-input-wrap--success' : ''}`}>
                            <svg viewBox='0 0 24 24' fill='none' width='16' height='16' className='connect-acct__token-input-icon'>
                                <rect x='3' y='11' width='18' height='11' rx='2' stroke='currentColor' strokeWidth='1.5'/>
                                <path d='M7 11V7a5 5 0 0 1 10 0v4' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                                <circle cx='12' cy='16' r='1.5' fill='currentColor'/>
                            </svg>
                            <input
                                className='connect-acct__token-input'
                                type={showToken ? 'text' : 'password'}
                                placeholder='Paste your API token here…'
                                value={apiToken}
                                onChange={e => { setApiToken(e.target.value); setTokenState('idle'); setTokenError(''); }}
                                onKeyDown={e => { if (e.key === 'Enter') handleTokenConnect(); }}
                                disabled={tokenState === 'verifying' || tokenState === 'success'}
                                autoComplete='off'
                                spellCheck={false}
                            />
                            <button
                                className='connect-acct__token-vis'
                                onClick={() => setShowToken(v => !v)}
                                tabIndex={-1}
                                type='button'
                            >
                                {showToken ? (
                                    <svg viewBox='0 0 24 24' fill='none' width='15' height='15'>
                                        <path d='M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                                        <line x1='1' y1='1' x2='23' y2='23' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                                    </svg>
                                ) : (
                                    <svg viewBox='0 0 24 24' fill='none' width='15' height='15'>
                                        <path d='M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' stroke='currentColor' strokeWidth='1.5'/>
                                        <circle cx='12' cy='12' r='3' stroke='currentColor' strokeWidth='1.5'/>
                                    </svg>
                                )}
                            </button>
                            <button
                                className='connect-acct__token-paste'
                                onClick={handlePaste}
                                type='button'
                                disabled={tokenState === 'verifying' || tokenState === 'success'}
                            >
                                <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                                    <rect x='9' y='9' width='13' height='13' rx='2' stroke='currentColor' strokeWidth='1.5'/>
                                    <path d='M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                                </svg>
                                Paste
                            </button>
                        </div>

                        {tokenError && (
                            <div className='connect-acct__token-error'>
                                <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                                    <circle cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='1.5'/>
                                    <path d='M12 8v4M12 16h.01' stroke='currentColor' strokeWidth='2' strokeLinecap='round'/>
                                </svg>
                                {tokenError}
                            </div>
                        )}

                        {tokenState === 'success' && accountInfo && (
                            <div className='connect-acct__token-success'>
                                <svg viewBox='0 0 24 24' fill='none' width='14' height='14'>
                                    <polyline points='20 6 9 17 4 12' stroke='currentColor' strokeWidth='2.5' strokeLinecap='round' strokeLinejoin='round'/>
                                </svg>
                                <span>
                                    Connected as <strong>{accountInfo.loginid}</strong> — {accountInfo.balance.toFixed(2)} {accountInfo.currency}. Redirecting…
                                </span>
                            </div>
                        )}

                        <button
                            className={`connect-acct__btn connect-acct__btn--token${tokenState === 'success' ? ' connect-acct__btn--success' : ''}`}
                            onClick={handleTokenConnect}
                            disabled={tokenState === 'verifying' || tokenState === 'success' || !apiToken.trim()}
                        >
                            {tokenState === 'verifying' ? (
                                <><span className='connect-acct__spin'/>Verifying token…</>
                            ) : tokenState === 'success' ? (
                                <>
                                    <svg viewBox='0 0 24 24' fill='none' width='16' height='16'>
                                        <polyline points='20 6 9 17 4 12' stroke='currentColor' strokeWidth='2.5' strokeLinecap='round' strokeLinejoin='round'/>
                                    </svg>
                                    Connected!
                                </>
                            ) : (
                                <>
                                    <svg viewBox='0 0 24 24' fill='none' width='16' height='16'>
                                        <path d='M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
                                    </svg>
                                    Connect with API Token
                                </>
                            )}
                        </button>

                        <div className='connect-acct__token-hint'>
                            <svg viewBox='0 0 24 24' fill='none' width='12' height='12'>
                                <path d='M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' stroke='currentColor' strokeWidth='1.5' strokeLinejoin='round'/>
                            </svg>
                            Your token is verified directly against Deriv's servers and stored only in your browser's local storage. It is never sent to any third-party server.
                        </div>
                    </div>
                )}

                {/* Security note — always visible */}
                <div className='connect-acct__security'>
                    <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                        <path d='M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' stroke='currentColor' strokeWidth='1.5' strokeLinejoin='round'/>
                    </svg>
                    Secure connection. Your credentials stay on Deriv's servers — only the API token is returned to this app.
                </div>
            </div>
        </div>
    );
};

export default ConnectAccount;
