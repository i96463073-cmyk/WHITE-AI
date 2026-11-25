# WHITE AI — Institutional Forex & Gold Market Intelligence Terminal

WHITE AI is an independent quantitative **Forex and Gold (XAUUSD)** market-intelligence and signal-generation platform built with **Next.js (App Router), TypeScript, Tailwind CSS, TradingView Lightweight Charts v5, PostgreSQL, and Drizzle ORM**.

> **Important Disclosure — Analysis & Signals Only (No Auto-Trading):**  
> WHITE AI **never** executes live trades, connects to broker trading permissions, or manages accounts automatically. Structural Confluence Scores (0–100) measure analytical alignment and are **not** probabilities of profit.

---

## Supported Markets (Exclusively Forex & Gold)

| Category | Instruments |
|---|---|
| Forex Majors | `EURUSD`, `GBPUSD`, `USDJPY`, `USDCHF`, `USDCAD`, `AUDUSD`, `NZDUSD` |
| Forex Crosses | `GBPJPY`, `EURJPY` |
| Spot Gold | `XAUUSD` |

---

## Core Architecture

```text
.
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── analysis/route.ts        # Full MTF + SMC + Signal + Narration API
│   │   │   ├── backtest/route.ts        # Causal zero-look-ahead backtest API
│   │   │   ├── health/route.ts          # Database healthcheck
│   │   │   ├── markets/overview/route.ts# Batch live quotes + sessions
│   │   │   ├── news/route.ts            # Macro calendar (EAT) + Central Bank RSS
│   │   │   ├── review/route.ts          # Performance review & strategy versions
│   │   │   ├── sessions/route.ts        # Kenya EAT global sessions + DST + Dead Zone
│   │   │   ├── settings/route.ts        # Persisted terminal & risk guard settings
│   │   │   └── signals/                 # DB-backed signal history & outcome resolver
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── brain/                           # Independent Zero-LLM Quantitative Brain
│   │   ├── analyze.ts                   # MTF pipeline orchestrator
│   │   ├── backtesting.ts               # Causal walk-forward backtester (IS/OOS)
│   │   ├── indicators.ts                # ATR, EMA, RSI, ADX, momentum, candle patterns
│   │   ├── liquidity.ts                 # BSL/SSL, EQH/EQL, PDH/PDL, PWH/PWL, sweeps
│   │   ├── market-structure.ts          # Causal swings, BOS/CHoCH, displacement, P/D
│   │   ├── performance-review.ts        # Honest live performance & governance review
│   │   ├── risk-management.ts           # Exact FX/Gold pip value & lot sizing
│   │   ├── signal-engine.ts             # Transparent 0-100 confluence + audio script
│   │   └── zones.ts                     # Validated OB, Breaker, Mitigation, FVG/iFVG
│   ├── components/                      # Responsive Obsidian Terminal UI
│   ├── db/                              # PostgreSQL Drizzle ORM schema & defaults
│   ├── services/
│   │   ├── market-data/                 # Provider-adapter layer (BiQuote + Twelve Data)
│   │   ├── news/                        # Economic calendar, Central Bank RSS, News Risk
│   │   └── sessions/                    # Africa/Nairobi (EAT) DST & Dead Zone engine
│   └── shared/types/trading.ts          # Shared strict TypeScript domain types
├── database/migrations/0001_init_d1.sql # Cloudflare D1 migration schema
├── scripts/termux-setup.sh              # Android Termux safe ZIP & setup script
├── tests/verify-brain.ts                # Quantitative engine verification tests
├── wrangler.toml                        # Cloudflare Workers/D1 deployment config
└── .env.example                         # Environment variable template
```

---

## Market Data & News Provider Audit (Honest Capabilities & Limits)

| Service | Auth Required | Rate Limit | Capabilities & Limitations |
|---|---|---|---|
| **BiQuote** (`biquote.io`) — Primary | **None** (Free) | 15,000 req/min per IP | Real-time MT5 FX & XAUUSD bid/ask/spread + OHLC (`1m`–`1d` rolling windows: 300 M1, 288 M5, 192 M15/M30, 168 H1, 180 H4, 500 D1). `W1`/`MN1` derived mathematically from `D1`. Includes 54-country economic calendar. |
| **Twelve Data** — Secondary Adapter | `TWELVE_DATA_API_KEY` | 8 req/min, 800 req/day (Free) | Supports Forex & XAU/USD native `1min`–`1month`. Free tier is delayed and lacks live broker bid/ask spread. |
| **Official Central Bank RSS** | **None** (Free) | Public RSS | Direct press releases from Federal Reserve, ECB, Bank of England, and Bank of Japan. |
| **Marketaux News** — Optional | `MARKETAUX_API_KEY` | 100 req/day, 3 articles/req (Free) | Entity-tagged financial news; optional supplement when configured server-side. |

---

## Quick Start (Local / Linux / Android Termux)

### 1. Beginner-Friendly Android Termux Setup (No Android Studio Required)

```bash
# Update Termux packages and install Node.js, Git, and Unzip
pkg update && pkg upgrade -y
pkg install -y nodejs-lts git unzip postgresql

# Clone your GitHub repository
git clone https://github.com/YOUR_USERNAME/WHITE-AI.git
cd WHITE-AI

# Run the safe Termux inspector, ZIP extractor, and build verifier
bash scripts/termux-setup.sh
```

### 2. Local Development & Database Push

```bash
cp .env.example .env
# Edit .env and set DATABASE_URL (plus optional TWELVE_DATA_API_KEY / MARKETAUX_API_KEY)

npm install
npx drizzle-kit push
npm run dev
```

### 3. Production Validation & Build

```bash
npx next typegen
npm exec tsc -- --noEmit --pretty false
npm run build
```

---

## GitHub Workflow Commands

```bash
# Clone repository
git clone https://github.com/YOUR_USERNAME/WHITE-AI.git

# Pull latest updates
git pull origin main

# Stage, commit, and push changes (verify .env is never staged!)
git status
git add .
git commit -m "Update WHITE AI analytical engine and terminal"
git push origin main
```

---

## Cloudflare Deployment Guide

This repository runs natively on Next.js + PostgreSQL and includes `wrangler.toml` and `database/migrations/0001_init_d1.sql` for Cloudflare Workers/OpenNext + D1 deployment:

```bash
# 1. Authenticate with Cloudflare
npx wrangler login

# 2. Create Cloudflare D1 database & copy the returned database_id into wrangler.toml
npx wrangler d1 create white-ai-db

# 3. Apply D1 SQL migrations
npx wrangler d1 migrations apply white-ai-db --remote

# 4. Configure optional server-side secrets (never put keys in frontend code)
npx wrangler secret put TWELVE_DATA_API_KEY
npx wrangler secret put MARKETAUX_API_KEY

# 5. Build and deploy using OpenNext for Cloudflare (requires @opennextjs/cloudflare)
# Note: verify deployment after connecting your Cloudflare account & D1 database adapter.
npx wrangler deploy
```

---

## Browser Capabilities & Honest Notes

- **Audio Explanations**: Uses browser `window.speechSynthesis` (no paid AI subscription required). Available on Chrome, Edge, Safari, and Android browsers with TTS voices installed.
- **Video Explanations**: Uses HTML5 `<canvas>` (1280×720) + `MediaRecorder` exporting `.mp4` where supported or `.webm` automatically. Because browser security sandboxes `speechSynthesis` audio from `MediaRecorder`, exported videos embed crisp burned-in subtitles and Web Audio chapter cues while voice narration plays live in the browser.
- **Backtesting**: Strictly causal walk-forward simulation over verified historical candles with spread, slippage, and commission modeling. Historical candle feeds cannot replay tick-level historical news release spreads.
