import {
  INSTRUMENT_SPECS,
  type Candle,
  type CandleFeedResult,
  type QuoteTick,
  type SupportedSymbol,
  type Timeframe,
} from "@/shared/types/trading";
import type { MarketDataProviderAdapter, ProviderAuditMetadata } from "./types";
import { validateAndSanitizeCandles } from "./validator";

const TWELVEDATA_BASE = "https://api.twelvedata.com";

const TD_INTERVAL_MAP: Record<Timeframe, string> = {
  M1: "1min",
  M5: "5min",
  M15: "15min",
  M30: "30min",
  H1: "1h",
  H4: "4h",
  D1: "1day",
  W1: "1week",
  MN1: "1month",
};

interface TDTimeSeriesResponse {
  status?: string;
  message?: string;
  values?: {
    datetime: string;
    open: string;
    high: string;
    low: string;
    close: string;
    volume?: string;
  }[];
}

interface TDPriceResponse {
  price?: string;
  status?: string;
  message?: string;
}

export class TwelveDataAdapter implements MarketDataProviderAdapter {
  readonly id = "twelvedata" as const;
  readonly name = "Twelve Data FX/Metals API";

  private getApiKey(): string | null {
    const key = process.env.TWELVE_DATA_API_KEY?.trim();
    return key && key.length > 0 ? key : null;
  }

  isConfigured(): boolean {
    return this.getApiKey() !== null;
  }

  getAuditMetadata(): ProviderAuditMetadata {
    return {
      id: "twelvedata",
      name: this.name,
      configured: this.isConfigured(),
      requiresApiKey: true,
      envVarName: "TWELVE_DATA_API_KEY",
      supportsForex: true,
      supportsXauusd: true,
      supportedTimeframes: ["MN1", "W1", "D1", "H4", "H1", "M30", "M15", "M5", "M1"],
      isDelayedOnFreeTier: true,
      rateLimitSummary: "Free Basic plan: 8 API credits/min, 800 credits/day.",
      historicalDepthSummary:
        "Native 1min through 1month time_series (up to 5,000 bars per request).",
      licensingAndLimitations:
        "Requires free API key (TWELVE_DATA_API_KEY). Free tier is delayed and does not provide live broker bid/ask spread.",
    };
  }

  async fetchQuote(symbol: SupportedSymbol): Promise<QuoteTick | null> {
    const apiKey = this.getApiKey();
    if (!apiKey) return null;
    const spec = INSTRUMENT_SPECS[symbol];
    const url = `${TWELVEDATA_BASE}/price?symbol=${encodeURIComponent(spec.twelveDataSymbol)}&apikey=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as TDPriceResponse;
    const price = Number(data.price);
    if (!Number.isFinite(price) || price <= 0) return null;

    return {
      symbol,
      description: spec.displayName,
      bid: price,
      ask: price,
      mid: price,
      spread: 0,
      spreadPips: 0,
      high: price,
      low: price,
      direction: "FLAT",
      dayDiffPercent: null,
      timestamp: new Date().toISOString(),
      source: "Twelve Data (Free Tier — Delayed, No Spread)",
      providerId: this.id,
      marketState: "unknown",
      stale: false,
      delayed: true,
      delayNote: "Twelve Data free tier returns delayed reference prices without broker bid/ask spread.",
      quoteAgeSeconds: 0,
    };
  }

  async fetchBatchQuotes(symbols: SupportedSymbol[]): Promise<Record<string, QuoteTick>> {
    const apiKey = this.getApiKey();
    if (!apiKey) return {};
    const out: Record<string, QuoteTick> = {};
    // Respect 8 req/min free limit by using batch symbol comma syntax
    const tdSymbols = symbols.map((s) => INSTRUMENT_SPECS[s].twelveDataSymbol).join(",");
    const url = `${TWELVEDATA_BASE}/price?symbol=${encodeURIComponent(tdSymbols)}&apikey=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return out;
    const data = (await res.json()) as Record<string, TDPriceResponse>;
    const nowIso = new Date().toISOString();

    for (const sym of symbols) {
      const spec = INSTRUMENT_SPECS[sym];
      const item = data[spec.twelveDataSymbol];
      const price = Number(item?.price);
      if (Number.isFinite(price) && price > 0) {
        out[sym] = {
          symbol: sym,
          description: spec.displayName,
          bid: price,
          ask: price,
          mid: price,
          spread: 0,
          spreadPips: 0,
          high: price,
          low: price,
          direction: "FLAT",
          dayDiffPercent: null,
          timestamp: nowIso,
          source: "Twelve Data (Delayed Reference)",
          providerId: this.id,
          marketState: "unknown",
          stale: false,
          delayed: true,
          delayNote: "Twelve Data free-tier delayed quote (bid/ask spread unavailable).",
          quoteAgeSeconds: 0,
        };
      }
    }
    return out;
  }

  async fetchCandles(
    symbol: SupportedSymbol,
    timeframe: Timeframe,
    limit = 250
  ): Promise<CandleFeedResult> {
    const fetchedAt = new Date().toISOString();
    const apiKey = this.getApiKey();
    if (!apiKey) {
      return {
        symbol,
        timeframe,
        candles: [],
        providerId: this.id,
        dataSource: "Twelve Data (Not Configured)",
        fetchedAt,
        isDelayed: true,
        delayNote: "Set TWELVE_DATA_API_KEY in server environment variables to activate Twelve Data.",
        aggregatedFrom: null,
        validation: {
          isValid: false,
          candleCount: 0,
          rejectedCandles: 0,
          missingIntervals: 0,
          isStale: true,
          isDelayed: true,
          staleReason: "TWELVE_DATA_API_KEY is not configured.",
          lastCandleTime: null,
          lastQuoteTime: null,
          spreadPips: null,
          abnormalSpread: false,
          warnings: ["Twelve Data API key is not configured."],
        },
        error: "TWELVE_DATA_API_KEY is not configured.",
      };
    }

    const spec = INSTRUMENT_SPECS[symbol];
    const interval = TD_INTERVAL_MAP[timeframe];
    const url = `${TWELVEDATA_BASE}/time_series?symbol=${encodeURIComponent(spec.twelveDataSymbol)}&interval=${interval}&outputsize=${Math.min(limit, 500)}&timezone=UTC&apikey=${encodeURIComponent(apiKey)}`;

    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`Twelve Data HTTP ${res.status}`);
      const payload = (await res.json()) as TDTimeSeriesResponse;
      if (payload.status === "error" || !payload.values) {
        throw new Error(payload.message || "Twelve Data returned no values");
      }

      const rawBars: Candle[] = payload.values.map((v) => {
        const iso = v.datetime.includes(" ")
          ? `${v.datetime.replace(" ", "T")}Z`
          : `${v.datetime}T00:00:00Z`;
        const tsMs = Date.parse(iso);
        return {
          time: Math.floor(tsMs / 1000),
          openTime: new Date(tsMs).toISOString(),
          open: Number(v.open),
          high: Number(v.high),
          low: Number(v.low),
          close: Number(v.close),
          volume: Number(v.volume || 0),
          tickVolume: Number(v.volume || 0),
          isOpen: false,
        };
      });

      const delayNote =
        "Twelve Data free-tier feed may be delayed and does not include live broker spread.";
      const { candles, validation } = validateAndSanitizeCandles(
        rawBars,
        symbol,
        timeframe,
        null,
        true,
        delayNote
      );

      return {
        symbol,
        timeframe,
        candles,
        providerId: this.id,
        dataSource: "Twelve Data (Delayed Free Tier)",
        fetchedAt,
        isDelayed: true,
        delayNote,
        aggregatedFrom: null,
        validation,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Twelve Data fetch error";
      return {
        symbol,
        timeframe,
        candles: [],
        providerId: this.id,
        dataSource: "Twelve Data (Error)",
        fetchedAt,
        isDelayed: true,
        delayNote: null,
        aggregatedFrom: null,
        validation: {
          isValid: false,
          candleCount: 0,
          rejectedCandles: 0,
          missingIntervals: 0,
          isStale: true,
          isDelayed: true,
          staleReason: msg,
          lastCandleTime: null,
          lastQuoteTime: null,
          spreadPips: null,
          abnormalSpread: false,
          warnings: [msg],
        },
        error: msg,
      };
    }
  }
}
