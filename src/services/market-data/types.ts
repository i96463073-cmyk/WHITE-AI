import type {
  CandleFeedResult,
  QuoteTick,
  SupportedSymbol,
  Timeframe,
} from "@/shared/types/trading";

export interface ProviderAuditMetadata {
  id: "biquote" | "twelvedata";
  name: string;
  configured: boolean;
  requiresApiKey: boolean;
  envVarName: string | null;
  supportsForex: boolean;
  supportsXauusd: boolean;
  supportedTimeframes: Timeframe[];
  isDelayedOnFreeTier: boolean;
  rateLimitSummary: string;
  historicalDepthSummary: string;
  licensingAndLimitations: string;
}

export interface MarketDataProviderAdapter {
  readonly id: "biquote" | "twelvedata";
  readonly name: string;
  isConfigured(): boolean;
  getAuditMetadata(): ProviderAuditMetadata;
  fetchBatchQuotes(symbols: SupportedSymbol[]): Promise<Record<string, QuoteTick>>;
  fetchQuote(symbol: SupportedSymbol): Promise<QuoteTick | null>;
  fetchCandles(
    symbol: SupportedSymbol,
    timeframe: Timeframe,
    limit?: number
  ): Promise<CandleFeedResult>;
}
