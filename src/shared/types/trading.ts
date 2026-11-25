export const SUPPORTED_SYMBOLS = [
  "EURUSD",
  "GBPUSD",
  "USDJPY",
  "USDCHF",
  "USDCAD",
  "AUDUSD",
  "NZDUSD",
  "GBPJPY",
  "EURJPY",
  "XAUUSD",
] as const;

export type SupportedSymbol = (typeof SUPPORTED_SYMBOLS)[number];

export const ALL_TIMEFRAMES = [
  "MN1",
  "W1",
  "D1",
  "H4",
  "H1",
  "M30",
  "M15",
  "M5",
  "M1",
] as const;

export type Timeframe = (typeof ALL_TIMEFRAMES)[number];

export const HIGHER_TIMEFRAMES: Timeframe[] = ["MN1", "W1", "D1", "H4", "H1"];
export const LOWER_TIMEFRAMES: Timeframe[] = ["M30", "M15", "M5", "M1"];

export interface InstrumentSpec {
  symbol: SupportedSymbol;
  displayName: string;
  category: "FOREX_MAJOR" | "FOREX_CROSS" | "GOLD";
  baseCurrency: string;
  quoteCurrency: string;
  digits: number;
  pipSize: number;
  contractSize: number;
  unitLabel: "pips" | "points";
  typicalSpreadPips: number;
  maxNormalSpreadPips: number;
  twelveDataSymbol: string;
  relevantCurrencies: string[];
  relevantCountries: string[];
  contractNotes: string;
}

export const INSTRUMENT_SPECS: Record<SupportedSymbol, InstrumentSpec> = {
  EURUSD: {
    symbol: "EURUSD",
    displayName: "Euro / US Dollar",
    category: "FOREX_MAJOR",
    baseCurrency: "EUR",
    quoteCurrency: "USD",
    digits: 5,
    pipSize: 0.0001,
    contractSize: 100000,
    unitLabel: "pips",
    typicalSpreadPips: 0.8,
    maxNormalSpreadPips: 3.5,
    twelveDataSymbol: "EUR/USD",
    relevantCurrencies: ["EUR", "USD"],
    relevantCountries: ["EU", "DE", "US"],
    contractNotes: "Standard FX lot = 100,000 EUR (~$10/pip in USD account).",
  },
  GBPUSD: {
    symbol: "GBPUSD",
    displayName: "British Pound / US Dollar",
    category: "FOREX_MAJOR",
    baseCurrency: "GBP",
    quoteCurrency: "USD",
    digits: 5,
    pipSize: 0.0001,
    contractSize: 100000,
    unitLabel: "pips",
    typicalSpreadPips: 1.1,
    maxNormalSpreadPips: 4.5,
    twelveDataSymbol: "GBP/USD",
    relevantCurrencies: ["GBP", "USD"],
    relevantCountries: ["GB", "US"],
    contractNotes: "Standard FX lot = 100,000 GBP (~$10/pip in USD account).",
  },
  USDJPY: {
    symbol: "USDJPY",
    displayName: "US Dollar / Japanese Yen",
    category: "FOREX_MAJOR",
    baseCurrency: "USD",
    quoteCurrency: "JPY",
    digits: 3,
    pipSize: 0.01,
    contractSize: 100000,
    unitLabel: "pips",
    typicalSpreadPips: 1.0,
    maxNormalSpreadPips: 4.5,
    twelveDataSymbol: "USD/JPY",
    relevantCurrencies: ["USD", "JPY"],
    relevantCountries: ["US", "JP"],
    contractNotes: "Standard FX lot = 100,000 USD; pip value fluctuates with USDJPY rate.",
  },
  USDCHF: {
    symbol: "USDCHF",
    displayName: "US Dollar / Swiss Franc",
    category: "FOREX_MAJOR",
    baseCurrency: "USD",
    quoteCurrency: "CHF",
    digits: 5,
    pipSize: 0.0001,
    contractSize: 100000,
    unitLabel: "pips",
    typicalSpreadPips: 1.2,
    maxNormalSpreadPips: 4.5,
    twelveDataSymbol: "USD/CHF",
    relevantCurrencies: ["USD", "CHF"],
    relevantCountries: ["US", "CH"],
    contractNotes: "Standard FX lot = 100,000 USD; pip value fluctuates with USDCHF rate.",
  },
  USDCAD: {
    symbol: "USDCAD",
    displayName: "US Dollar / Canadian Dollar",
    category: "FOREX_MAJOR",
    baseCurrency: "USD",
    quoteCurrency: "CAD",
    digits: 5,
    pipSize: 0.0001,
    contractSize: 100000,
    unitLabel: "pips",
    typicalSpreadPips: 1.3,
    maxNormalSpreadPips: 5.0,
    twelveDataSymbol: "USD/CAD",
    relevantCurrencies: ["USD", "CAD"],
    relevantCountries: ["US", "CA"],
    contractNotes: "Standard FX lot = 100,000 USD; pip value fluctuates with USDCAD rate.",
  },
  AUDUSD: {
    symbol: "AUDUSD",
    displayName: "Australian Dollar / US Dollar",
    category: "FOREX_MAJOR",
    baseCurrency: "AUD",
    quoteCurrency: "USD",
    digits: 5,
    pipSize: 0.0001,
    contractSize: 100000,
    unitLabel: "pips",
    typicalSpreadPips: 1.1,
    maxNormalSpreadPips: 4.5,
    twelveDataSymbol: "AUD/USD",
    relevantCurrencies: ["AUD", "USD"],
    relevantCountries: ["AU", "US"],
    contractNotes: "Standard FX lot = 100,000 AUD (~$10/pip in USD account).",
  },
  NZDUSD: {
    symbol: "NZDUSD",
    displayName: "New Zealand Dollar / US Dollar",
    category: "FOREX_MAJOR",
    baseCurrency: "NZD",
    quoteCurrency: "USD",
    digits: 5,
    pipSize: 0.0001,
    contractSize: 100000,
    unitLabel: "pips",
    typicalSpreadPips: 1.4,
    maxNormalSpreadPips: 5.0,
    twelveDataSymbol: "NZD/USD",
    relevantCurrencies: ["NZD", "USD"],
    relevantCountries: ["NZ", "US"],
    contractNotes: "Standard FX lot = 100,000 NZD (~$10/pip in USD account).",
  },
  GBPJPY: {
    symbol: "GBPJPY",
    displayName: "British Pound / Japanese Yen",
    category: "FOREX_CROSS",
    baseCurrency: "GBP",
    quoteCurrency: "JPY",
    digits: 3,
    pipSize: 0.01,
    contractSize: 100000,
    unitLabel: "pips",
    typicalSpreadPips: 2.0,
    maxNormalSpreadPips: 7.5,
    twelveDataSymbol: "GBP/JPY",
    relevantCurrencies: ["GBP", "JPY"],
    relevantCountries: ["GB", "JP"],
    contractNotes: "Cross pair: 100,000 GBP lot; pip value in USD depends on live USDJPY rate.",
  },
  EURJPY: {
    symbol: "EURJPY",
    displayName: "Euro / Japanese Yen",
    category: "FOREX_CROSS",
    baseCurrency: "EUR",
    quoteCurrency: "JPY",
    digits: 3,
    pipSize: 0.01,
    contractSize: 100000,
    unitLabel: "pips",
    typicalSpreadPips: 1.6,
    maxNormalSpreadPips: 6.5,
    twelveDataSymbol: "EUR/JPY",
    relevantCurrencies: ["EUR", "JPY"],
    relevantCountries: ["EU", "DE", "JP"],
    contractNotes: "Cross pair: 100,000 EUR lot; pip value in USD depends on live USDJPY rate.",
  },
  XAUUSD: {
    symbol: "XAUUSD",
    displayName: "Gold Spot / US Dollar",
    category: "GOLD",
    baseCurrency: "XAU",
    quoteCurrency: "USD",
    digits: 2,
    pipSize: 0.1,
    contractSize: 100,
    unitLabel: "pips",
    typicalSpreadPips: 2.5,
    maxNormalSpreadPips: 12.0,
    twelveDataSymbol: "XAU/USD",
    relevantCurrencies: ["USD", "XAU"],
    relevantCountries: ["US", "EU", "GB"],
    contractNotes:
      "Standard Gold CFD lot = 100 troy oz ($10 per $0.10 pip / $100 per $1.00 move). Verify broker contract size.",
  },
};

export function isSupportedSymbol(value: string): value is SupportedSymbol {
  return (SUPPORTED_SYMBOLS as readonly string[]).includes(value);
}

export function isSupportedTimeframe(value: string): value is Timeframe {
  return (ALL_TIMEFRAMES as readonly string[]).includes(value);
}

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  M1: 60,
  M5: 300,
  M15: 900,
  M30: 1800,
  H1: 3600,
  H4: 14400,
  D1: 86400,
  W1: 604800,
  MN1: 2592000,
};

export interface Candle {
  time: number; // Unix timestamp in seconds (UTC)
  openTime: string; // ISO 8601 UTC
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  tickVolume: number;
  isOpen: boolean;
}

export interface QuoteTick {
  symbol: SupportedSymbol;
  description: string;
  bid: number;
  ask: number;
  mid: number;
  spread: number;
  spreadPips: number;
  high: number;
  low: number;
  direction: "UP" | "DOWN" | "FLAT";
  dayDiffPercent: number | null;
  timestamp: string;
  source: string;
  providerId: string;
  marketState: "open" | "closed" | "unknown";
  stale: boolean;
  delayed: boolean;
  delayNote: string | null;
  quoteAgeSeconds: number;
}

export interface MarketDataValidation {
  isValid: boolean;
  candleCount: number;
  rejectedCandles: number;
  missingIntervals: number;
  isStale: boolean;
  isDelayed: boolean;
  staleReason: string | null;
  lastCandleTime: string | null;
  lastQuoteTime: string | null;
  spreadPips: number | null;
  abnormalSpread: boolean;
  warnings: string[];
}

export interface CandleFeedResult {
  symbol: SupportedSymbol;
  timeframe: Timeframe;
  candles: Candle[];
  providerId: string;
  dataSource: string;
  fetchedAt: string;
  isDelayed: boolean;
  delayNote: string | null;
  aggregatedFrom: Timeframe | null;
  validation: MarketDataValidation;
  error?: string;
}

export type TrendBias = "BULLISH" | "BEARISH" | "NEUTRAL";
export type SignalDirection = "BUY" | "SELL" | "WAIT" | "NO_TRADE";

export interface SwingPoint {
  index: number;
  time: number;
  price: number;
  type: "HIGH" | "LOW";
  label: "HH" | "HL" | "LH" | "LL" | "EQH" | "EQL" | "SH" | "SL";
}

export interface StructureEvent {
  index: number;
  time: number;
  price: number;
  brokenLevel: number;
  type: "BOS" | "CHoCH";
  direction: "BULLISH" | "BEARISH";
  displacementConfirmed: boolean;
  description: string;
}

export interface DisplacementEvent {
  index: number;
  time: number;
  direction: "BULLISH" | "BEARISH";
  bodyToAtr: number;
  rangeToAtr: number;
  high: number;
  low: number;
}

export interface PremiumDiscountZone {
  rangeHigh: number;
  rangeLow: number;
  equilibrium: number;
  oteHigh: number;
  oteLow: number;
  currentPrice: number;
  positionPercent: number; // 0 = rangeLow, 100 = rangeHigh
  zone: "PREMIUM" | "DISCOUNT" | "EQUILIBRIUM";
}

export interface SupportResistanceLevel {
  price: number;
  type: "SUPPORT" | "RESISTANCE" | "PIVOT";
  touches: number;
  strength: number; // 1-100
  lastTouchTime: number;
}

export interface Trendline {
  type: "ASCENDING" | "DESCENDING";
  startTime: number;
  startPrice: number;
  endTime: number;
  endPrice: number;
  touches: number;
}

export interface CandlePattern {
  index: number;
  time: number;
  name: string;
  bias: "BULLISH" | "BEARISH" | "NEUTRAL";
  significance: "HIGH" | "MEDIUM" | "LOW";
}

export interface IndicatorSnapshot {
  atr14: number;
  atrPips: number;
  atrBaseline: number;
  volatilityRatio: number;
  volatilityState: "LOW" | "NORMAL" | "HIGH" | "EXTREME";
  ema20: number;
  ema50: number;
  ema200: number | null;
  rsi14: number;
  adx14: number;
  plusDI: number;
  minusDI: number;
  trendStrength: "WEAK" | "MODERATE" | "STRONG";
  momentumScore: number; // -100 to +100
  recentPatterns: CandlePattern[];
}

export interface MarketStructureAnalysis {
  bias: TrendBias;
  swings: SwingPoint[];
  structureEvents: StructureEvent[];
  latestEvent: StructureEvent | null;
  displacements: DisplacementEvent[];
  hasRecentDisplacement: boolean;
  recentDisplacementDirection: TrendBias;
  premiumDiscount: PremiumDiscountZone;
  supportResistance: SupportResistanceLevel[];
  trendlines: Trendline[];
  sequenceSummary: string;
}

export interface LiquidityPool {
  id: string;
  type: "BSL" | "SSL";
  category:
    | "EQH"
    | "EQL"
    | "SWING_HIGH"
    | "SWING_LOW"
    | "PDH"
    | "PDL"
    | "PWH"
    | "PWL"
    | "ASIAN_HIGH"
    | "ASIAN_LOW"
    | "LONDON_HIGH"
    | "LONDON_LOW"
    | "NY_HIGH"
    | "NY_LOW";
  price: number;
  touches: number;
  swept: boolean;
  sweptAtTime: number | null;
  startTime: number;
  label: string;
}

export interface LiquiditySweep {
  poolId: string;
  poolLabel: string;
  side: "BSL" | "SSL";
  sweptLevel: number;
  sweepExtreme: number;
  closePrice: number;
  index: number;
  time: number;
  isStopHunt: boolean;
  rejectionConfirmed: boolean;
  displacementAfterSweep: boolean;
  postSweepDirection: TrendBias;
  description: string;
}

export interface KeyReferenceLevels {
  pdh: number | null;
  pdl: number | null;
  pwh: number | null;
  pwl: number | null;
  asianHigh: number | null;
  asianLow: number | null;
  asianStartTime: number | null;
  asianEndTime: number | null;
  londonHigh: number | null;
  londonLow: number | null;
  londonStartTime: number | null;
  londonEndTime: number | null;
  nyHigh: number | null;
  nyLow: number | null;
  nyStartTime: number | null;
  nyEndTime: number | null;
}

export interface LiquidityAnalysis {
  pools: LiquidityPool[];
  equalHighs: LiquidityPool[];
  equalLows: LiquidityPool[];
  sweeps: LiquiditySweep[];
  latestSweep: LiquiditySweep | null;
  referenceLevels: KeyReferenceLevels;
  nearestBSL: LiquidityPool | null;
  nearestSSL: LiquidityPool | null;
  summary: string;
}

export interface InstitutionalZone {
  id: string;
  kind: "ORDER_BLOCK" | "BREAKER_BLOCK" | "MITIGATION_BLOCK" | "SUPPLY" | "DEMAND";
  direction: "BULLISH" | "BEARISH";
  high: number;
  low: number;
  midpoint: number;
  startTime: number;
  endTime: number;
  status: "ACTIVE" | "TESTED" | "MITIGATED" | "INVALIDATED";
  qualityScore: number; // 0-100
  isValidContext: boolean;
  reasons: string[];
}

export interface FairValueGap {
  id: string;
  kind: "FVG" | "iFVG";
  direction: "BULLISH" | "BEARISH";
  high: number;
  low: number;
  midpoint: number;
  sizeToAtr: number;
  startTime: number;
  endTime: number;
  status: "OPEN" | "PARTIALLY_FILLED" | "FILLED" | "INVERTED";
  fillPercent: number;
  qualityScore: number;
  isValidContext: boolean;
}

export interface ZoneAnalysis {
  orderBlocks: InstitutionalZone[];
  breakerBlocks: InstitutionalZone[];
  mitigationBlocks: InstitutionalZone[];
  supplyDemandZones: InstitutionalZone[];
  fairValueGaps: FairValueGap[];
  inverseFairValueGaps: FairValueGap[];
  activeConfluentZone: InstitutionalZone | null;
  activeConfluentFvg: FairValueGap | null;
  summary: string;
}

export interface TimeframeBiasEntry {
  timeframe: Timeframe;
  tier: "HTF" | "LTF";
  bias: TrendBias;
  trendStrength: "WEAK" | "MODERATE" | "STRONG";
  latestStructure: string;
  premiumDiscount: "PREMIUM" | "DISCOUNT" | "EQUILIBRIUM";
  atrPips: number;
  candleCount: number;
  available: boolean;
  isAggregated: boolean;
}

export interface MultiTimeframeAnalysis {
  htfBias: TrendBias;
  ltfBias: TrendBias;
  alignmentScore: number; // 0-100
  isAligned: boolean;
  entries: TimeframeBiasEntry[];
  summary: string;
}

export interface SessionInfo {
  id: "SYDNEY" | "TOKYO" | "LONDON" | "NEW_YORK" | "LONDON_NY_OVERLAP";
  name: string;
  isActive: boolean;
  isDst: boolean;
  localTimeZone: string;
  localTimeFormatted: string;
  eatStart: string;
  eatEnd: string;
  eatStartHour: number;
  eatEndHour: number;
  volatilityProfile: "LOW" | "MODERATE" | "HIGH" | "PEAK";
  description: string;
}

export interface DeadZoneStatus {
  isDeadZone: boolean;
  code: "NONE" | "WEEKEND_CLOSED" | "ROLLOVER_ILLIQUID" | "LOW_VOLATILITY" | "ABNORMAL_SPREAD" | "THIN_SESSION_TRANSITION";
  label: string;
  reasons: string[];
}

export interface SessionSnapshot {
  utcTime: string;
  kenyaTimeFormatted: string;
  kenyaDateFormatted: string;
  kenyaHourDecimal: number;
  dayOfWeekUtc: string;
  isForexMarketOpen: boolean;
  activeSessions: string[];
  primarySession: string;
  volatilityRegime: "CLOSED" | "LOW" | "MODERATE" | "HIGH" | "PEAK";
  isTransitionWindow: boolean;
  sessions: SessionInfo[];
  deadZone: DeadZoneStatus;
}

export interface EconomicEvent {
  id: string;
  name: string;
  currency: string;
  countryCode: string;
  timeUtc: string;
  timeKenya: string;
  timeMode: string;
  impact: "HIGH" | "MEDIUM" | "LOW";
  category: string;
  actual: number | null;
  forecast: number | null;
  previous: number | null;
  revisedPrevious: number | null;
  unit: string;
  multiplier: string;
  digits: number;
  status: "CONFIRMED" | "UPCOMING" | "UNAVAILABLE";
  formattedActual: string;
  formattedForecast: string;
  formattedPrevious: string;
  marketImplications: string;
  source: string;
  sourceUrl: string | null;
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  url: string;
  publisher: string;
  sourceType: "CENTRAL_BANK" | "MARKET_NEWS" | "MARKETAUX";
  centralBank: "FED" | "ECB" | "BOE" | "BOJ" | null;
  currencies: string[];
  publishedAtUtc: string;
  publishedAtKenya: string;
}

export interface NewsRiskAssessment {
  level: "CLEAR" | "CAUTION" | "HIGH_NEWS_RISK";
  shouldBlockSignal: boolean;
  statusBanner: string;
  reasons: string[];
  upcomingHighImpact: EconomicEvent[];
  recentHighImpact: EconomicEvent[];
  preWindowMinutes: number;
  postWindowMinutes: number;
  sourceAvailable: boolean;
}

export interface ConfluenceFactor {
  id: string;
  label: string;
  category: string;
  points: number;
  maxPoints: number;
  status: "POSITIVE" | "NEUTRAL" | "PENALTY";
  reason: string;
}

export interface TradingSignal {
  instrument: SupportedSymbol;
  timeframe: Timeframe;
  direction: SignalDirection;
  headline: string;
  entryPrice: number | null;
  entryZoneLow: number | null;
  entryZoneHigh: number | null;
  stopLoss: number | null;
  tp1: number | null;
  tp2: number | null;
  tp3: number | null;
  stopLossPips: number | null;
  riskRewardRatio: number | null;
  htfBias: TrendBias;
  ltfConfirmation: string;
  confluenceScore: number; // 0-100
  minThreshold: number;
  confluenceDisclaimer: string;
  confluenceFactors: ConfluenceFactor[];
  marketStructureExplanation: string;
  liquidityExplanation: string;
  zoneExplanation: string;
  newsRiskAssessment: string;
  invalidationConditions: string[];
  timestampUtc: string;
  timestampKenya: string;
  dataSource: string;
  sessionName: string;
  strategyVersion: string;
}

export interface AudioNarrationScript {
  fullScript: string;
  sections: {
    id: string;
    title: string;
    text: string;
    durationSec: number;
  }[];
}

export interface FullMarketAnalysis {
  symbol: SupportedSymbol;
  spec: InstrumentSpec;
  timeframe: Timeframe;
  quote: QuoteTick | null;
  candles: Candle[];
  dataSource: string;
  providerId: string;
  fetchedAt: string;
  isDelayed: boolean;
  delayNote: string | null;
  validation: MarketDataValidation;
  indicators: IndicatorSnapshot;
  structure: MarketStructureAnalysis;
  liquidity: LiquidityAnalysis;
  zones: ZoneAnalysis;
  multiTimeframe: MultiTimeframeAnalysis;
  sessions: SessionSnapshot;
  newsRisk: NewsRiskAssessment;
  signal: TradingSignal;
  narration: AudioNarrationScript;
}

export interface RiskCalculationInput {
  symbol: SupportedSymbol;
  accountBalance: number;
  accountCurrency: "USD" | "EUR" | "GBP" | "KES";
  riskPercent: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2?: number;
  takeProfit3?: number;
  conversionRates?: Record<string, number>;
}

export interface RiskCalculationResult {
  symbol: SupportedSymbol;
  direction: "BUY" | "SELL";
  accountCurrency: string;
  riskAmount: number;
  stopLossDistancePips: number;
  pipValuePerStandardLot: number;
  standardLots: number;
  miniLots: number;
  microLots: number;
  units: number;
  potentialLoss: number;
  tp1Profit: number;
  tp1RR: number;
  tp2Profit: number | null;
  tp2RR: number | null;
  tp3Profit: number | null;
  tp3RR: number | null;
  warnings: string[];
  disclaimer: string;
}

export interface BacktestConfig {
  symbol: SupportedSymbol;
  timeframe: Timeframe;
  initialBalance: number;
  riskPercent: number;
  spreadPips: number;
  slippagePips: number;
  commissionPerLot: number;
  minConfluence: number;
  minRiskReward: number;
  inSampleRatio: number; // e.g. 0.7 = 70% IS, 30% OOS
  strategyVersion: string;
}

export interface BacktestTrade {
  id: number;
  sampleSegment: "IN_SAMPLE" | "OUT_OF_SAMPLE";
  direction: "BUY" | "SELL";
  signalTime: string;
  entryTime: string;
  exitTime: string;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  exitPrice: number;
  outcome: "WIN" | "LOSS" | "BREAKEVEN" | "OPEN_AT_END";
  rMultiple: number;
  pnl: number;
  balanceAfter: number;
  confluenceScore: number;
  sessionName: string;
}

export interface BacktestSegmentMetrics {
  totalTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  winRate: number;
  avgRR: number;
  expectancyR: number;
  profitFactor: number;
  maxDrawdownPercent: number;
  netReturnPercent: number;
}

export interface BacktestResult {
  id?: number;
  config: BacktestConfig;
  dataSource: string;
  candleCount: number;
  dateRangeStart: string;
  dateRangeEnd: string;
  inSampleBars: number;
  outOfSampleBars: number;
  finalBalance: number;
  overall: BacktestSegmentMetrics;
  inSample: BacktestSegmentMetrics;
  outOfSample: BacktestSegmentMetrics;
  equityCurve: { time: string; balance: number; drawdownPercent: number; segment: "IN_SAMPLE" | "OUT_OF_SAMPLE" }[];
  trades: BacktestTrade[];
  methodologyNotes: string[];
  createdAt: string;
}

export interface StrategyParameters {
  minConfluenceThreshold: number;
  minRiskReward: number;
  swingLookback: number;
  atrDisplacementMultiplier: number;
  fvgMinAtrRatio: number;
  requireLiquiditySweepOrZone: boolean;
  requireHtfAlignment: boolean;
  deadZoneStrictMode: boolean;
  newsPreWindowMinutes: number;
  newsPostWindowMinutes: number;
}

export interface TerminalSettingsData {
  accountBalance: number;
  accountCurrency: "USD" | "EUR" | "GBP" | "KES";
  defaultRiskPercent: number;
  minConfluenceThreshold: number;
  minRiskReward: number;
  newsPreWindowMinutes: number;
  newsPostWindowMinutes: number;
  newsMediumImpactFilter: boolean;
  deadZoneStrictMode: boolean;
  preferredProvider: "biquote" | "twelvedata";
  activeStrategyVersion: string;
}
