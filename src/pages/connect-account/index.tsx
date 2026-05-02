import React, { useCallback, useState } from 'react';
import { generateOAuthURL } from '@/components/shared';
import { standalone_routes } from '@/components/shared';
import { handleOidcAuthFailure } from '@/utils/auth-utils';
import { requestOidcAuthentication } from '@deriv-com/auth-client';
import './connect-account.scss';

// ─── Scope info shown to the user ────────────────────────────────────────────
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

// ─── Component ────────────────────────────────────────────────────────────────
const ConnectAccount: React.FC = () => {
    const [isConnecting, setIsConnecting] = useState(false);

    // Check if already logged in → redirect to bot
    React.useEffect(() => {
        const token = localStorage.getItem('authToken');
        if (token) {
            window.location.replace(standalone_routes.ai_trading_bot);
        }
    }, []);

    const handleConnect = useCallback(async () => {
        setIsConnecting(true);
        try {
            await requestOidcAuthentication({
                redirectCallbackUri: `${window.location.origin}/callback`,
                state: { account: 'USD' },
            });
        } catch (err) {
            handleOidcAuthFailure(err);
            // Fallback to direct OAuth URL
            window.location.href = generateOAuthURL();
        }
    }, []);

    return (
        <div className='connect-acct'>
            {/* Background glow */}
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
                        <div className='connect-acct__connector-dots'>
                            <span/><span/><span/>
                        </div>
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

                {/* Heading */}
                <h1 className='connect-acct__title'>Connect Your Deriv Account</h1>
                <p className='connect-acct__subtitle'>
                    Sign in to Deriv to enable real-time trading, live market analysis, and full account management directly from this platform.
                </p>

                {/* Account types */}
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

                {/* Divider */}
                <div className='connect-acct__section-label'>Permissions requested</div>

                {/* Scopes */}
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

                {/* Connect button */}
                <button
                    className='connect-acct__btn'
                    onClick={handleConnect}
                    disabled={isConnecting}
                >
                    {isConnecting ? (
                        <>
                            <span className='connect-acct__spin'/>
                            Redirecting to Deriv…
                        </>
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

                {/* Sign up link */}
                <div className='connect-acct__signup'>
                    Don't have an account?{' '}
                    <a href={standalone_routes.signup} target='_blank' rel='noopener noreferrer'>
                        Sign up free on Deriv
                    </a>
                </div>

                {/* Security note */}
                <div className='connect-acct__security'>
                    <svg viewBox='0 0 24 24' fill='none' width='13' height='13'>
                        <path d='M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' stroke='currentColor' strokeWidth='1.5' strokeLinejoin='round'/>
                    </svg>
                    You'll be redirected to Deriv's official website. Your credentials are never shared with this app — only the API token is returned.
                </div>
            </div>
        </div>
    );
};

export default ConnectAccount;
