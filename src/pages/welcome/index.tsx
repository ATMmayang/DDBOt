import React from 'react';
import { standalone_routes } from '@/components/shared';
import './welcome.scss';

const FEATURES = [
    {
        icon: (
            <svg viewBox='0 0 24 24' fill='none' width='28' height='28'>
                <circle cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='1.5'/>
                <path d='M12 8v4l3 3' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
            </svg>
        ),
        color: 'cyan',
        title: 'Real-Time AI Analysis',
        desc: "Live WebSocket feeds from Deriv's markets. Digit frequency, Even/Odd probability, Over/Under barriers and RSI — all updated tick by tick.",
    },
    {
        icon: (
            <svg viewBox='0 0 24 24' fill='none' width='28' height='28'>
                <rect x='3' y='3' width='18' height='18' rx='3' stroke='currentColor' strokeWidth='1.5'/>
                <path d='M3 9h18M9 21V9' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
            </svg>
        ),
        color: 'purple',
        title: 'Probability Distribution',
        desc: 'Visual horizontal bar charts show exactly how often each digit (0–9) appears across your selected tick window — 50, 100, 200 or 500 ticks.',
    },
    {
        icon: (
            <svg viewBox='0 0 24 24' fill='none' width='28' height='28'>
                <path d='M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5' stroke='currentColor' strokeWidth='1.5' strokeLinejoin='round'/>
            </svg>
        ),
        color: 'gold',
        title: 'Trade Recommendations',
        desc: 'AI engine calculates the highest-confidence trade from EVEN/ODD, OVER/UNDER, MATCH/DIFFER and RISE/FALL — refreshed every 30 seconds.',
    },
    {
        icon: (
            <svg viewBox='0 0 24 24' fill='none' width='28' height='28'>
                <path d='M22 12h-4l-3 9L9 3l-3 9H2' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
            </svg>
        ),
        color: 'green',
        title: 'Automated Trading Bots',
        desc: 'Build no-code bots using a visual block editor. Import pre-built strategies or create your own with full control over staking, entry and exit logic.',
    },
    {
        icon: (
            <svg viewBox='0 0 24 24' fill='none' width='28' height='28'>
                <rect x='3' y='11' width='18' height='11' rx='2' stroke='currentColor' strokeWidth='1.5'/>
                <path d='M7 11V7a5 5 0 0 1 10 0v4' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
            </svg>
        ),
        color: 'magenta',
        title: 'Secure API Token Login',
        desc: "Connect your Deriv account instantly with your personal API token. No passwords stored — your credentials stay on Deriv's servers.",
    },
    {
        icon: (
            <svg viewBox='0 0 24 24' fill='none' width='28' height='28'>
                <path d='M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
                <circle cx='9' cy='7' r='4' stroke='currentColor' strokeWidth='1.5'/>
                <path d='M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'/>
            </svg>
        ),
        color: 'cyan',
        title: 'Global Trader Community',
        desc: '10+ Volatility Index markets. Demo and real accounts. Built for traders worldwide — from first-timers to professional algorithmic traders.',
    },
];

const STATS = [
    { value: '10+', label: 'Live Markets' },
    { value: '30s', label: 'Signal Refresh' },
    { value: '100%', label: 'Free to Use' },
    { value: '24/7', label: 'Live Data' },
];

interface WelcomeProps {
    onEnter?: () => void;
}

const Welcome: React.FC<WelcomeProps> = ({ onEnter }) => {
    return (
        <div className='welcome'>
            {/* ── Animated background ─────────────────────────────── */}
            <div className='welcome__bg'>
                <div className='welcome__orb welcome__orb--1'/>
                <div className='welcome__orb welcome__orb--2'/>
                <div className='welcome__orb welcome__orb--3'/>
                <div className='welcome__grid-lines'/>
            </div>

            {/* ── Hero ────────────────────────────────────────────── */}
            <section className='welcome__hero'>
                <div className='welcome__badge'>
                    <span className='welcome__badge-dot'/>
                    Live on Deriv Markets — Real-Time Data
                </div>

                <h1 className='welcome__title'>
                    <span className='welcome__title-brand'>Q-Trades</span>
                    <br/>
                    <span className='welcome__title-sub'>AI Trading Platform</span>
                </h1>

                <p className='welcome__tagline'>
                    Professional-grade artificial intelligence trading tools for Volatility Index markets.
                    Probability analysis, automated bots, and real-time recommendations — all in one platform.
                </p>

                {/* ── Primary Enter Site CTA ──────────────────────── */}
                {onEnter && (
                    <div className='welcome__enter-wrap'>
                        <button className='welcome__enter-btn' onClick={onEnter}>
                            <span className='welcome__enter-btn-glow'/>
                            <svg viewBox='0 0 24 24' fill='none' width='22' height='22'>
                                <circle cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='1.5'/>
                                <path d='M10 8l4 4-4 4' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'/>
                            </svg>
                            Enter Site
                        </button>
                        <p className='welcome__enter-hint'>
                            Access the full trading platform → dashboard, bot builder, live analysis &amp; more
                        </p>
                    </div>
                )}

                <div className='welcome__ctas'>
                    <a className='welcome__cta welcome__cta--secondary' href={standalone_routes.analysis_tool}>
                        <svg viewBox='0 0 24 24' fill='none' width='18' height='18'>
                            <path d='M22 12h-4l-3 9L9 3l-3 9H2' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
                        </svg>
                        Live Analysis
                    </a>
                    <a className='welcome__cta welcome__cta--ghost' href={standalone_routes.connect_account}>
                        <svg viewBox='0 0 24 24' fill='none' width='18' height='18'>
                            <path d='M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round'/>
                        </svg>
                        Connect Account
                    </a>
                </div>

                {/* Stats */}
                <div className='welcome__stats'>
                    {STATS.map(s => (
                        <div key={s.label} className='welcome__stat'>
                            <span className='welcome__stat-value'>{s.value}</span>
                            <span className='welcome__stat-label'>{s.label}</span>
                        </div>
                    ))}
                </div>
            </section>

            {/* ── Features ─────────────────────────────────────────── */}
            <section className='welcome__features'>
                <div className='welcome__section-header'>
                    <h2 className='welcome__section-title'>Everything traders need</h2>
                    <p className='welcome__section-sub'>
                        Built on Deriv&apos;s WebSocket API — live market data, zero latency, globally accessible.
                    </p>
                </div>
                <div className='welcome__feature-grid'>
                    {FEATURES.map(f => (
                        <div key={f.title} className={`welcome__feature-card welcome__feature-card--${f.color}`}>
                            <div className={`welcome__feature-icon welcome__feature-icon--${f.color}`}>
                                {f.icon}
                            </div>
                            <h3 className='welcome__feature-title'>{f.title}</h3>
                            <p className='welcome__feature-desc'>{f.desc}</p>
                        </div>
                    ))}
                </div>
            </section>

            {/* ── Bottom Enter Site ─────────────────────────────────── */}
            {onEnter && (
                <section className='welcome__bottom-enter'>
                    <button className='welcome__enter-btn' onClick={onEnter}>
                        <span className='welcome__enter-btn-glow'/>
                        <svg viewBox='0 0 24 24' fill='none' width='22' height='22'>
                            <circle cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='1.5'/>
                            <path d='M10 8l4 4-4 4' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'/>
                        </svg>
                        Enter Trading Platform
                    </button>
                </section>
            )}

            {/* ── CTA banner ───────────────────────────────────────── */}
            <section className='welcome__banner'>
                <div className='welcome__banner-inner'>
                    <div className='welcome__banner-text'>
                        <h2>Start trading smarter today</h2>
                        <p>Generate your Deriv API token, paste it on the dashboard, and you&apos;re live in seconds.</p>
                    </div>
                    <div className='welcome__banner-actions'>
                        <a className='welcome__cta welcome__cta--primary' href={standalone_routes.connect_account}>
                            Connect with Deriv
                        </a>
                        <a className='welcome__cta welcome__cta--ghost' href={standalone_routes.signup} target='_blank' rel='noopener noreferrer'>
                            Create free account
                        </a>
                    </div>
                </div>
            </section>

            {/* ── Footer ───────────────────────────────────────────── */}
            <footer className='welcome__footer'>
                <div className='welcome__footer-brand'>
                    <span className='welcome__footer-logo'>Q</span>
                    <span><strong>Q-Trades</strong> — AI Trading Platform</span>
                </div>
                <p className='welcome__footer-note'>
                    Powered by Deriv WebSocket API. Trading carries risk — only trade what you can afford to lose.
                    Q-Trades is an independent analysis platform and is not affiliated with Deriv Ltd.
                </p>
                {onEnter && (
                    <button className='welcome__footer-enter' onClick={onEnter}>
                        Skip to Trading Platform →
                    </button>
                )}
            </footer>
        </div>
    );
};

export default Welcome;
