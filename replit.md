# Deriv Bot

## Overview

Deriv Bot is a web-based automated trading platform that allows users to create trading bots without coding. The application uses a visual block-based programming interface (powered by Blockly) to let users design trading strategies. Users can build bots from scratch, use quick strategies, or import existing bot configurations. The platform supports both demo and real trading accounts through the Deriv trading API.

### AI Trading Bot (Custom Page)
A dedicated real-time AI trading page at `/ai-trading-bot` with:
- Live WebSocket connection to Deriv API (authorize → ticks_history → proposal → buy)
- Real-time Even/Odd and Over/Under digit analysis
- Configurable settings: market, stake, take profit, stop loss, tick period, min confidence
- Full trade lifecycle management with P&L tracking and win/loss stats
- Activity log, trade history, and risk progress bars
- Navigation item "AI Trading Bot" added to the header dropdown

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Framework
- **React 18** with TypeScript as the primary UI framework
- **MobX** for state management across the application
- Stores are organized in `src/stores/` with a root store pattern that aggregates domain-specific stores (client, dashboard, chart, run-panel, etc.)

### Build System
- **Rsbuild** as the primary build tool (modern, fast bundler)
- Webpack configuration available as fallback
- Babel for transpilation with support for decorators and class properties

### Visual Programming
- **Blockly** library for the drag-and-drop bot building interface
- Custom blocks and toolbox configurations for trading-specific operations
- Workspace serialization for saving/loading bot strategies

### Trading Integration
- **@deriv/deriv-api** for WebSocket-based communication with Deriv trading servers
- Real-time market data streaming and order execution
- Support for multiple account types (demo, real, wallet-based)

### Authentication
- OAuth2-based authentication flow with OIDC support
- Token Management Backend (TMB) integration for enhanced session handling
- Multi-account support with account switching capabilities

### Charting
- **@deriv/deriv-charts** for displaying market data and trade visualizations
- Real-time chart updates during bot execution

### PWA Support
- Service worker for offline capabilities
- Installable as a Progressive Web App on mobile devices
- Offline fallback page

### Internationalization
- **@deriv-com/translations** for multi-language support
- CDN-based translation loading with Crowdin integration

### Analytics & Monitoring
- **RudderStack** for event tracking and analytics
- **Datadog** for session replay and performance monitoring
- **TrackJS** for error tracking in production

## External Dependencies

### Deriv Ecosystem Packages
- `@deriv-com/auth-client` - Authentication client
- `@deriv-com/analytics` - Analytics integration
- `@deriv-com/quill-ui` / `@deriv-com/quill-ui-next` - UI component library
- `@deriv-com/translations` - Internationalization
- `@deriv/deriv-api` - Trading API client
- `@deriv/deriv-charts` - Charting library

### Cloud Services
- **Cloudflare Pages** - Deployment platform
- **Google Drive API** - Bot strategy storage and sync
- **LiveChat** - Customer support integration
- **Intercom** - In-app messaging (feature-flagged)
- **GrowthBook** - Feature flag management
- **Survicate** - User surveys

### Third-Party Libraries
- `blockly` - Visual programming blocks
- `mobx` / `mobx-react-lite` - State management
- `react-router-dom` - Client-side routing
- `formik` - Form handling
- `@tanstack/react-query` - Server state management
- `js-cookie` - Cookie management
- `localforage` - Client-side storage
- `lz-string` / `pako` - Compression utilities

## Recent Changes

### AI Market Scanner — Analysis Tab (May 2026)
- Added two-tab layout: **Scanner** (existing multi-market scan) and **Analysis** (new deep-dive tab)
- Analysis tab opens a dedicated live WebSocket subscription (`ticks_history` + `subscribe: 1`) for the selected market
- Maintains a rolling 100-tick buffer updated in real time
- **Section 1 — Digit Analysis**: rank cards (🥇🥈🥉 most-appearing + ❌ least-appearing), plus a 0–9 frequency bar chart with gold/red highlights for best/worst digit; last-digit live indicator
- **Section 2 — Even/Odd Analysis**: horizontal progress bars for even vs odd split; highlighted recommendation box (EVEN or ODD) based on higher frequency
- **Section 3 — Over/Under Analysis**: full barrier table (0–9) with mini inline bars for each Over/Under %; best barrier highlighted with ★ star; recommendation box showing the highest-frequency Over/Under contract with barrier and win-rate
- Market selector dropdown (all 10 volatility symbols) with live tick counter
- All styles fully nested inside `.ai-scanner {}` BEM block in `ai-market-scanner.scss`
- Files: `src/components/ai-market-scanner/AIMarketScanner.tsx`, `src/components/ai-market-scanner/ai-market-scanner.scss`

### Package / Build Fixes (May 2026)
- Removed 30 phantom entries from `package-lock.json`; fixed resolved URLs for 6 real packages
- Replaced corrupted `@deriv/quill-icons` dist with clean 2.2.0 tarball extraction
- Production build passes exit 0 (~14–15s) via `npm run build`

### Free Bots Feature (December 2025)
- Added Free Bots page with 12 pre-built trading bot templates
- Bot cards display with category filtering (Speed Trading, AI Trading, Pattern Analysis, etc.)
- Click-to-load functionality that imports bot XML into Bot Builder
- Responsive card design with hover effects and loading states
- Bot XML files stored in `/public/bots/` directory
- Files: `src/pages/free-bots/index.tsx`, `src/pages/free-bots/free-bots.scss`