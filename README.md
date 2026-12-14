
# WHITE AI — Forex & Gold Market Intelligence

WHITE AI is a market-analysis and signal-generation platform focused on Forex and Gold (XAUUSD).

It uses Next.js, TypeScript, Drizzle ORM, Cloudflare Workers and Cloudflare D1.

**Database:** Cloudflare D1 (SQLite)

**Hosting:** Cloudflare Workers

**Source code:** GitHub

**Timezone:** Africa/Nairobi (EAT)

> WHITE AI provides market analysis and signals. It does not guarantee profits or automatically execute trades.

## Supported Markets

- EURUSD
- GBPUSD
- USDJPY
- USDCHF
- USDCAD
- AUDUSD
- NZDUSD
- GBPJPY
- EURJPY
- XAUUSD (Gold)

## Core Features

- Multi-timeframe market analysis
- Market structure: BOS and CHoCH
- Smart Money Concepts
- Liquidity and liquidity sweeps
- Order blocks and fair value gaps
- Premium and discount zones
- Market volatility and activity detection
- Forex and Gold signal generation
- Entry, stop-loss and take-profit analysis
- Backtesting and performance review
- Economic news calendar
- Central bank news monitoring
- Kenya trading sessions and market timing
- Risk management and position sizing
- Signal history and outcome tracking

## Technology Architecture

| Component | Technology |
|---|---|
| Frontend | Next.js and React |
| Backend | Cloudflare Workers |
| Database | Cloudflare D1 |
| Database ORM | Drizzle ORM |
| Deployment | OpenNext for Cloudflare |
| Source control | GitHub |
| Charts | TradingView Lightweight Charts |

## Database Configuration

WHITE AI uses Cloudflare D1.

The database is configured in `wrangler.toml`:

- Database name: `white-ai-db`
- Binding: `DB`
- Migration directory: `database/migrations`

The application accesses the database through:

`src/db/index.ts`

Do not configure PostgreSQL, Neon, or `DATABASE_URL`.

## Environment Variables

Optional server-side API keys:

- `TWELVE_DATA_API_KEY`
- `MARKETAUX_API_KEY`

Cloudflare secrets should be configured through the Cloudflare dashboard or Wrangler.

Never commit real API keys or secrets to GitHub.

## Database Migrations

Migration files are stored in:

`database/migrations/`

After verifying the migration files and D1 database configuration, apply migrations using:

```bash
npx wrangler d1 migrations apply white-ai-db --remote
```

Do not run PostgreSQL commands or `drizzle-kit push` against the D1 database.

## Cloudflare Deployment

The project uses OpenNext for Cloudflare.

Build and deploy:

```bash
npm install
npm run deploy
```

The deployment configuration is stored in:

- `wrangler.toml`
- `open-next.config.ts`
- `package.json`

## Health Check

The database health endpoint is:

`/api/health`

It checks whether the application can connect to Cloudflare D1.

## Project Structure

```text
src/
  app/
    api/
      analysis/
      backtest/
      health/
      markets/
      news/
      review/
      sessions/
      settings/
      signals/
  brain/
  components/
  db/
  services/
  shared/

database/
  migrations/

scripts/
tests/

wrangler.toml
drizzle.config.json
package.json
```

## Important Rules

1. Cloudflare D1 is the only application database.
2. Do not reintroduce PostgreSQL or Neon dependencies.
3. All database operations must use the D1 connection in `src/db/index.ts`.
4. Database schema changes must have corresponding D1 migrations.
5. Never expose private API keys in frontend code.
6. Verify database health before considering deployment complete.
7. Do not claim a signal is guaranteed to win.
