import {
  INSTRUMENT_SPECS,
  type Candle,
  type CandleFeedResult,
  type QuoteTick,
  type SupportedSymbol,
  type Timeframe,
} from "@/shared/types/trading";
import type { MarketDataProviderAdapter, ProviderAuditMetadata } from "./types";
import { aggregateDailyCandles, validateAndSanitizeCandles } from "./validator";

const BIQUOTE_BASE_URL = "https://biquote.io/api";

const BIQUOTE_INTERVAL_MAP: Partial<Record<Timeframe, string>> = {
  M1: "1m",
  M5: "5m",
  M15: "15m",
  M30: "30m",
  H1: "1h",
  H4: "4h",
  D1: "1d",
};

const DEFAULT_LIMITS: Record<Timeframe, number> = {
  M1: 300,
  M5: 288,
  M15: 192,
  M30: 192,
  H1: 168,
  H4: 180,
  D1: 500,
  W1: 500, // aggregated from D1
  MN1: 500, // aggregated from D1
};

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const quoteCache = new Map<string, CacheEntry<QuoteTick>>();
const batchQuoteCache = new Map<string, CacheEntry<Record<string, QuoteTick>>>();
const candleCache = new Map<string, CacheEntry<CandleFeedResult>>();

interface BiQuoteRawTick {
  symbol: string;
  description?: string;
  bid: number;
  ask: number;
  mid: number;
  spread: number;
  high: number;
  low: number;
  direction?: string;
  dayDiffPercent?: number;
  timestamp: string;
  source?: string;
  marketState?: string;
  stale?: boolean;
  quoteAgeSeconds?: number;
}

interface BiQuoteOhlcResponse {
  symbol: string;
  interval: string;
  bars?: {
    openTime: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume?: number;
    tickVolume?: number;
    isOpen?: boolean;
  }[];
}

function normalizeTick(symbol: SupportedSymbol, raw: BiQuoteRawTick): QuoteTick {
  const spec = INSTRUMENT_SPECS[symbol];
  const bid = Number(raw.bid);
  const ask = Number(raw.ask);
  const mid = Number.isFinite(raw.mid) && raw.mid > 0 ? Number(raw.mid) : (bid + ask) / 2;
  const spread = Number.isFinite(raw.spread) ? Number(raw.spread) : Math.max(0, ask - bid);
  const spreadPips = Number((spread / spec.pipSize).toFixed(2));
  const marketState =
    raw.marketState === "open"
      ? "open"
      : raw.marketState === "closed"
        ? "closed"
        : "unknown";
  const quoteAgeSeconds = Number.isFinite(raw.quoteAgeSeconds)
    ? Number(raw.quoteAgeSeconds)
    : 0;
  const stale = Boolean(raw.stale) || (marketState === "open" && quoteAgeSeconds > 300);

  return {
    symbol,
    description: raw.description || spec.displayName,
    bid,
    ask,
    mid,
    spread,
    spreadPips,
    high: Number.isFinite(raw.high) ? Number(raw.high) : mid,
    low: Number.isFinite(raw.low) ? Number(raw.low) : mid,
    direction:
      raw.direction === "UP"
        ? "UP"
        : raw.direction === "DOWN"
          ? "DOWN"
          : "FLAT",
    dayDiffPercent:
      marketState === "closed"
        ? null
        : Number.isFinite(raw.dayDiffPercent)
          ? Number(raw.dayDiffPercent)
          : null,
    timestamp: raw.timestamp || new Date().toISOString(),
    source: `BiQuote (${raw.source || "MT5 Feed"})`,
    providerId: "biquote",
    marketState,
    stale,
    delayed: false,
    delayNote:
      marketState === "closed"
        ? "Forex/Gold market is currently closed; showing last recorded quote."
        : null,
    quoteAgeSeconds,
  };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 10000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "WHITE-AI-Terminal/1.0",
      },
      cache: "no-store",
    });

    if (res.status === 429) {
      const retry = res.headers.get("Retry-After") || "60";
      throw new Error(`BiQuote rate limit exceeded. Retry after ${retry}s.`);
    }
    if (!res.ok) {
      throw new Error(`BiQuote HTTP ${res.status}: ${res.statusText}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export class BiQuoteAdapter implements MarketDataProviderAdapter {
  readonly id = "biquote" as const;
  readonly name = "BiQuote Real-Time FX/Gold API";

  isConfigured(): boolean {
    return true; // No API key required
  }

  getAuditMetadata(): ProviderAuditMetadata {
    return {
      id: "biquote",
      name: this.name,
      configured: true,
      requiresApiKey: false,
      envVarName: null,
      supportsForex: true,
      supportsXauusd: true,
      supportedTimeframes: ["MN1", "W1", "D1", "H4", "H1", "M30", "M15", "M5", "M1"],
      isDelayedOnFreeTier: false,
      rateLimitSummary: "15,000 requests/min per IP (no key required; batch quotes supported).",
      historicalDepthSummary:
        "Rolling windows: 300 M1, 288 M5, 192 M15/M30, 168 H1, 180 H4, 500 D1 bars (W1/MN1 derived mathematically from D1).",
      licensingAndLimitations:
        "Public MT5 tick & OHLC feed (mid-price bars, tickVolume instead of exchange volume). W1/MN1 limited to ~500 daily bars (~1.5 years).",
    };
  }

  async fetchBatchQuotes(symbols: SupportedSymbol[]): Promise<Record<string, QuoteTick>> {
    const cacheKey = symbols.join(",");
    const cached = batchQuoteCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const params = new URLSearchParams();
    for (const sym of symbols) {
      params.append("symbols", sym);
    }

    const url = `${BIQUOTE_BASE_URL}/latest?${params.toString()}`;
    const rawMap = await fetchJsonWithTimeout<Record<string, BiQuoteRawTick>>(url);
    const result: Record<string, QuoteTick> = {};
    const now = Date.now();

    for (const sym of symbols) {
      const raw = rawMap[sym];
      if (raw && Number.isFinite(raw.bid) && Number.isFinite(raw.ask) && raw.bid > 0) {
        const tick = normalizeTick(sym, raw);
        result[sym] = tick;
        quoteCache.set(sym, { value: tick, expiresAt: now + 10_000 });
      }
    }

    batchQuoteCache.set(cacheKey, { value: result, expiresAt: now + 10_000 });
    return result;
  }

  async fetchQuote(symbol: SupportedSymbol): Promise<QuoteTick | null> {
    const cached = quoteCache.get(symbol);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    try {
      const raw = await fetchJsonWithTimeout<BiQuoteRawTick>(
        `${BIQUOTE_BASE_URL}/${encodeURIComponent(symbol)}`
      );
      if (!raw || !Number.isFinite(raw.bid) || raw.bid <= 0) return null;
      const tick = normalizeTick(symbol, raw);
      quoteCache.set(symbol, { value: tick, expiresAt: Date.now() + 10_000 });
      return tick;
    } catch {
      return null;
    }
  }

  async fetchCandles(
    symbol: SupportedSymbol,
    timeframe: Timeframe,
    limit?: number
  ): Promise<CandleFeedResult> {
    const effectiveLimit = limit ?? DEFAULT_LIMITS[timeframe];
    const cacheKey = `${symbol}:${timeframe}:${effectiveLimit}`;
    const cached = candleCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const fetchedAt = new Date().toISOString();
    const needsDailyAggregation = timeframe === "W1" || timeframe === "MN1";
    const apiInterval = needsDailyAggregation ? "1d" : BIQUOTE_INTERVAL_MAP[timeframe] || "1h";
    const apiLimit = needsDailyAggregation ? 500 : effectiveLimit;

    try {
      const [rawOhlc, quote] = await Promise.all([
        fetchJsonWithTimeout<BiQuoteOhlcResponse>(
          `${BIQUOTE_BASE_URL}/${encodeURIComponent(symbol)}/ohlc?interval=${apiInterval}&limit=${apiLimit}`
        ),
        this.fetchQuote(symbol),
      ]);

      const rawBars: Candle[] = (rawOhlc.bars || []).map((b) => {
        const tsMs = Date.parse(b.openTime);
        return {
          time: Math.floor(tsMs / 1000),
          openTime: new Date(tsMs).toISOString(),
          open: Number(b.open),
          high: Number(b.high),
          low: Number(b.low),
          close: Number(b.close),
          volume: Number(b.volume || 0),
          tickVolume: Number(b.tickVolume || 0),
          isOpen: Boolean(b.isOpen),
        };
      });

      const processedBars = needsDailyAggregation
        ? aggregateDailyCandles(rawBars, timeframe)
        : rawBars;

      const isDelayed = false;
      const delayNote = needsDailyAggregation
        ? `BiQuote ${timeframe} candles are mathematically aggregated from verified D1 historical bars.`
        : quote?.marketState === "closed"
          ? "Forex/Gold market is currently closed; displaying last verified bars."
          : null;

      const { candles, validation } = validateAndSanitizeCandles(
        processedBars,
        symbol,
        timeframe,
        quote,
        isDelayed,
        delayNote
      );

      const result: CandleFeedResult = {
        symbol,
        timeframe,
        candles,
        providerId: this.id,
        dataSource: quote?.source || "BiQuote (MT5 Real-Time Feed)",
        fetchedAt,
        isDelayed,
        delayNote,
        aggregatedFrom: needsDailyAggregation ? "D1" : null,
        validation,
      };

      const ttlMs =
        timeframe === "M1"
          ? 15_000
          : timeframe === "M5" || timeframe === "M15"
            ? 30_000
            : timeframe === "M30" || timeframe === "H1"
              ? 60_000
              : 180_000;

      candleCache.set(cacheKey, { value: result, expiresAt: Date.now() + ttlMs });
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to fetch candles from BiQuote";
      return {
        symbol,
        timeframe,
        candles: [],
        providerId: this.id,
        dataSource: "BiQuote (Unavailable)",
        fetchedAt,
        isDelayed: false,
        delayNote: null,
        aggregatedFrom: null,
        validation: {
          isValid: false,
          candleCount: 0,
          rejectedCandles: 0,
          missingIntervals: 0,
          isStale: true,
          isDelayed: false,
          staleReason: message,
          lastCandleTime: null,
          lastQuoteTime: null,
          spreadPips: null,
          abnormalSpread: false,
          warnings: [`Provider error: ${message}`],
        },
        error: message,
      };
    }
  }
}
