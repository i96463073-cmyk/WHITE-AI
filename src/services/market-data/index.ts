import {
  SUPPORTED_SYMBOLS,
  type CandleFeedResult,
  type QuoteTick,
  type SupportedSymbol,
  type Timeframe,
} from "@/shared/types/trading";
import { BiQuoteAdapter } from "./biquote-adapter";
import { TwelveDataAdapter } from "./twelvedata-adapter";
import type { MarketDataProviderAdapter, ProviderAuditMetadata } from "./types";

const biquote = new BiQuoteAdapter();
const twelvedata = new TwelveDataAdapter();

const providers: Record<"biquote" | "twelvedata", MarketDataProviderAdapter> = {
  biquote,
  twelvedata,
};

export function getProvidersAudit(): ProviderAuditMetadata[] {
  return [biquote.getAuditMetadata(), twelvedata.getAuditMetadata()];
}

function resolveProviderOrder(
  preferred: "biquote" | "twelvedata" = "biquote"
): MarketDataProviderAdapter[] {
  const ordered =
    preferred === "twelvedata" ? [twelvedata, biquote] : [biquote, twelvedata];
  return ordered.filter((p) => p.isConfigured());
}

export async function getMarketQuotes(
  symbols: SupportedSymbol[] = [...SUPPORTED_SYMBOLS],
  preferred: "biquote" | "twelvedata" = "biquote"
): Promise<{ quotes: Record<string, QuoteTick>; providerId: string; error: string | null }> {
  const chain = resolveProviderOrder(preferred);
  let lastError: string | null = null;

  for (const provider of chain) {
    try {
      const quotes = await provider.fetchBatchQuotes(symbols);
      if (Object.keys(quotes).length > 0) {
        return { quotes, providerId: provider.id, error: null };
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Provider quote fetch failed";
    }
  }

  return {
    quotes: {},
    providerId: chain[0]?.id || "none",
    error: lastError || "No market data provider returned verified quotes.",
  };
}

export async function getSingleQuote(
  symbol: SupportedSymbol,
  preferred: "biquote" | "twelvedata" = "biquote"
): Promise<QuoteTick | null> {
  const chain = resolveProviderOrder(preferred);
  for (const provider of chain) {
    const tick = await provider.fetchQuote(symbol);
    if (tick) return tick;
  }
  return null;
}

export async function getVerifiedCandles(
  symbol: SupportedSymbol,
  timeframe: Timeframe,
  preferred: "biquote" | "twelvedata" = "biquote",
  limit?: number
): Promise<CandleFeedResult> {
  const chain = resolveProviderOrder(preferred);
  let lastResult: CandleFeedResult | null = null;

  for (const provider of chain) {
    const res = await provider.fetchCandles(symbol, timeframe, limit);
    lastResult = res;
    if (res.candles.length > 0 && !res.error) {
      return res;
    }
  }

  return (
    lastResult || {
      symbol,
      timeframe,
      candles: [],
      providerId: "none",
      dataSource: "No Provider Available",
      fetchedAt: new Date().toISOString(),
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
        staleReason: "No verified market data provider is available.",
        lastCandleTime: null,
        lastQuoteTime: null,
        spreadPips: null,
        abnormalSpread: false,
        warnings: ["No verified market data provider is available. Prices are never fabricated."],
      },
      error: "No verified market data provider is available.",
    }
  );
}

export { providers };
