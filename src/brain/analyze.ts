import {
  INSTRUMENT_SPECS,
  type Candle,
  type FullMarketAnalysis,
  type SupportedSymbol,
  type TerminalSettingsData,
  type Timeframe,
} from "@/shared/types/trading";
import { getSingleQuote, getVerifiedCandles } from "@/services/market-data";
import { aggregateDailyCandles } from "@/services/market-data/validator";
import { evaluateMarketSessions } from "@/services/sessions/session-engine";
import {
  evaluateNewsRisk,
  fetchEconomicCalendar,
} from "@/services/news/news-engine";
import { computeIndicatorSnapshot } from "./indicators";
import { analyzeMarketStructure } from "./market-structure";
import { analyzeLiquidity, computeKeyReferenceLevels } from "./liquidity";
import { analyzeInstitutionalZones } from "./zones";
import {
  buildNarrationScript,
  evaluateMultiTimeframe,
  generateInstitutionalSignal,
} from "./signal-engine";

export async function runFullMarketAnalysis(
  symbol: SupportedSymbol,
  timeframe: Timeframe,
  settings: TerminalSettingsData
): Promise<FullMarketAnalysis> {
  const spec = INSTRUMENT_SPECS[symbol];
  const preferred = settings.preferredProvider;

  // Rate-limit aware MTF fetch set:
  // BiQuote allows 15,000 req/min so we can retrieve all 7 native intervals + aggregate W1/MN1 from D1.
  // Twelve Data free tier allows 8 req/min so we restrict to primary + D1 + H4 + H1.
  const tfsToFetch: Timeframe[] =
    preferred === "twelvedata"
      ? Array.from(new Set<Timeframe>([timeframe, "D1", "H4", "H1"]))
      : Array.from(
          new Set<Timeframe>([
            "D1",
            "H4",
            "H1",
            "M30",
            "M15",
            "M5",
            "M1",
            timeframe,
          ])
        ).filter((tf) => tf !== "W1" && tf !== "MN1");

  const [quote, calendarResult, ...feedResults] = await Promise.all([
    getSingleQuote(symbol, preferred),
    fetchEconomicCalendar(spec.relevantCountries),
    ...tfsToFetch.map((tf) => getVerifiedCandles(symbol, tf, preferred)),
  ]);

  const feedByTf = new Map<Timeframe, (typeof feedResults)[number]>();
  for (let i = 0; i < tfsToFetch.length; i++) {
    feedByTf.set(tfsToFetch[i], feedResults[i]);
  }

  const dailyFeed = feedByTf.get("D1");
  const dailyCandles = dailyFeed?.candles || [];
  const weeklyCandles =
    dailyCandles.length > 0 ? aggregateDailyCandles(dailyCandles, "W1") : [];
  const monthlyCandles =
    dailyCandles.length > 0 ? aggregateDailyCandles(dailyCandles, "MN1") : [];

  // Resolve active timeframe feed
  let primaryFeed = feedByTf.get(timeframe);
  if (!primaryFeed) {
    primaryFeed = await getVerifiedCandles(symbol, timeframe, preferred);
  }

  const primaryCandles =
    timeframe === "W1" && weeklyCandles.length > 0 && primaryFeed.candles.length === 0
      ? weeklyCandles
      : timeframe === "MN1" && monthlyCandles.length > 0 && primaryFeed.candles.length === 0
        ? monthlyCandles
        : primaryFeed.candles;

  const currentPrice =
    quote?.mid ??
    (primaryCandles.length > 0 ? primaryCandles[primaryCandles.length - 1].close : 0);

  // Build MTF candle map across all 9 timeframes
  const tfCandlesMap: Partial<
    Record<Timeframe, { candles: Candle[]; isAggregated: boolean }>
  > = {
    MN1: { candles: monthlyCandles, isAggregated: true },
    W1: { candles: weeklyCandles, isAggregated: true },
  };
  for (const [tf, feed] of feedByTf.entries()) {
    tfCandlesMap[tf] = {
      candles: feed.candles,
      isAggregated: feed.aggregatedFrom !== null,
    };
  }

  // Run analytical brain engines
  const { snapshot: indicators, atrSeries } = computeIndicatorSnapshot(
    primaryCandles,
    symbol
  );
  const structure = analyzeMarketStructure(primaryCandles, atrSeries, {
    swingLookback: primaryCandles.length < 30 ? 2 : 3,
  });

  const intradayForSessions =
    feedByTf.get("M15")?.candles ||
    feedByTf.get("H1")?.candles ||
    primaryCandles;
  const refLevels = computeKeyReferenceLevels(
    primaryCandles,
    dailyCandles,
    weeklyCandles,
    intradayForSessions
  );
  const liquidity = analyzeLiquidity(primaryCandles, atrSeries, structure, refLevels);
  const zones = analyzeInstitutionalZones(primaryCandles, atrSeries, structure);
  const multiTimeframe = evaluateMultiTimeframe(symbol, tfCandlesMap);

  const now = new Date();
  const sessions = evaluateMarketSessions(now, {
    volatilityRatio: indicators.volatilityRatio,
    abnormalSpread: primaryFeed.validation.abnormalSpread,
    spreadPips: primaryFeed.validation.spreadPips,
    strictDeadZone: settings.deadZoneStrictMode,
    marketState: quote?.marketState,
  });

  const newsRisk = evaluateNewsRisk(
    symbol,
    calendarResult.events,
    calendarResult.sourceAvailable,
    {
      preWindowMinutes: settings.newsPreWindowMinutes,
      postWindowMinutes: settings.newsPostWindowMinutes,
      includeMediumImpact: settings.newsMediumImpactFilter,
      volatilityRatio: indicators.volatilityRatio,
      abnormalSpread: primaryFeed.validation.abnormalSpread,
      nowMs: now.getTime(),
    }
  );

  const signal = generateInstitutionalSignal({
    symbol,
    timeframe,
    candles: primaryCandles,
    currentPrice,
    dataSource: primaryFeed.dataSource,
    validation: primaryFeed.validation,
    indicators,
    structure,
    liquidity,
    zones,
    multiTimeframe,
    sessions,
    newsRisk,
    minConfluenceThreshold: settings.minConfluenceThreshold,
    minRiskReward: settings.minRiskReward,
    strategyVersion: settings.activeStrategyVersion,
    now,
  });

  const narration = buildNarrationScript(
    symbol,
    signal,
    structure,
    liquidity,
    zones,
    sessions,
    newsRisk
  );

  return {
    symbol,
    spec,
    timeframe,
    quote,
    candles: primaryCandles,
    dataSource: primaryFeed.dataSource,
    providerId: primaryFeed.providerId,
    fetchedAt: primaryFeed.fetchedAt,
    isDelayed: primaryFeed.isDelayed,
    delayNote: primaryFeed.delayNote,
    validation: primaryFeed.validation,
    indicators,
    structure,
    liquidity,
    zones,
    multiTimeframe,
    sessions,
    newsRisk,
    signal,
    narration,
  };
}
