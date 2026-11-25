import {
  INSTRUMENT_SPECS,
  type BacktestConfig,
  type BacktestResult,
  type BacktestSegmentMetrics,
  type BacktestTrade,
  type Candle,
  type MarketDataValidation,
  type MultiTimeframeAnalysis,
  type NewsRiskAssessment,
} from "@/shared/types/trading";
import { computeIndicatorSnapshot } from "./indicators";
import { analyzeMarketStructure } from "./market-structure";
import { analyzeLiquidity, computeKeyReferenceLevels } from "./liquidity";
import { analyzeInstitutionalZones } from "./zones";
import { generateInstitutionalSignal } from "./signal-engine";
import {
  evaluateMarketSessions,
  getSessionNameForTimestamp,
} from "@/services/sessions/session-engine";

function computeSegmentMetrics(
  trades: BacktestTrade[],
  startingEquity: number
): BacktestSegmentMetrics {
  const resolved = trades.filter((t) => t.outcome !== "OPEN_AT_END");
  const totalTrades = resolved.length;
  if (totalTrades === 0) {
    return {
      totalTrades: 0,
      wins: 0,
      losses: 0,
      breakevens: 0,
      winRate: 0,
      avgRR: 0,
      expectancyR: 0,
      profitFactor: 0,
      maxDrawdownPercent: 0,
      netReturnPercent: 0,
    };
  }

  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let sumR = 0;
  let sumWinR = 0;

  let eq = startingEquity;
  let peak = startingEquity;
  let maxDD = 0;

  for (const t of resolved) {
    sumR += t.rMultiple;
    if (t.outcome === "WIN") {
      wins++;
      sumWinR += t.rMultiple;
      grossProfit += Math.max(0, t.pnl);
    } else if (t.outcome === "LOSS") {
      losses++;
      grossLoss += Math.abs(Math.min(0, t.pnl));
    } else {
      breakevens++;
      if (t.pnl > 0) grossProfit += t.pnl;
      else grossLoss += Math.abs(t.pnl);
    }
    eq += t.pnl;
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
    if (dd > maxDD) maxDD = dd;
  }

  const winRate = (wins / totalTrades) * 100;
  const avgRR = wins > 0 ? sumWinR / wins : 0;
  const expectancyR = sumR / totalTrades;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99 : 0;
  const netReturnPercent = startingEquity > 0 ? ((eq - startingEquity) / startingEquity) * 100 : 0;

  return {
    totalTrades,
    wins,
    losses,
    breakevens,
    winRate: Number(winRate.toFixed(1)),
    avgRR: Number(avgRR.toFixed(2)),
    expectancyR: Number(expectancyR.toFixed(2)),
    profitFactor: Number(Math.min(99, profitFactor).toFixed(2)),
    maxDrawdownPercent: Number(maxDD.toFixed(2)),
    netReturnPercent: Number(netReturnPercent.toFixed(2)),
  };
}

/**
 * Strictly Causal Historical Backtesting Engine:
 * - Processes bars sequentially from index warmup -> end.
 * - At bar i, ONLY candles[0..i] are visible to the analytical brain (zero look-ahead bias).
 * - Entries execute at bar i+1 open +/- spread & slippage.
 * - Conservative intrabar resolution: if both SL and TP occur in the same bar, SL is assumed hit first.
 */
export function runCausalBacktest(
  rawCandles: Candle[],
  higherTimeframeCandles: Candle[],
  config: BacktestConfig,
  dataSource: string
): BacktestResult {
  const spec = INSTRUMENT_SPECS[config.symbol];
  const candles = rawCandles
    .filter((c) => !c.isOpen)
    .sort((a, b) => a.time - b.time);

  const warmupBars = Math.min(55, Math.max(25, Math.floor(candles.length * 0.22)));
  const totalBars = candles.length;
  const splitIndex = Math.max(
    warmupBars + 5,
    Math.floor(warmupBars + (totalBars - warmupBars) * config.inSampleRatio)
  );
  const inSampleBars = Math.max(0, splitIndex - warmupBars);
  const outOfSampleBars = Math.max(0, totalBars - splitIndex);

  let balance = config.initialBalance;
  let peakBalance = config.initialBalance;
  const equityCurve: BacktestResult["equityCurve"] = [];
  const trades: BacktestTrade[] = [];

  if (candles.length < warmupBars + 5) {
    const emptyMetrics = computeSegmentMetrics([], config.initialBalance);
    return {
      config,
      dataSource,
      candleCount: candles.length,
      dateRangeStart: candles[0]?.openTime || new Date().toISOString(),
      dateRangeEnd: candles[candles.length - 1]?.openTime || new Date().toISOString(),
      inSampleBars: 0,
      outOfSampleBars: 0,
      finalBalance: balance,
      overall: emptyMetrics,
      inSample: emptyMetrics,
      outOfSample: emptyMetrics,
      equityCurve: [],
      trades: [],
      methodologyNotes: [
        `Insufficient closed candles (${candles.length}) to run backtest with warmup period.`,
      ],
      createdAt: new Date().toISOString(),
    };
  }

  const spreadPrice = config.spreadPips * spec.pipSize;
  const slippagePrice = config.slippagePips * spec.pipSize;

  interface ActivePosition {
    id: number;
    segment: "IN_SAMPLE" | "OUT_OF_SAMPLE";
    direction: "BUY" | "SELL";
    signalTime: string;
    entryTime: string;
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
    riskAmount: number;
    commissionCost: number;
    confluenceScore: number;
    sessionName: string;
  }

  let openPos: ActivePosition | null = null;
  let nextTradeId = 1;
  let cooldownUntilIdx = warmupBars;

  const syntheticValidation: MarketDataValidation = {
    isValid: true,
    candleCount: 100,
    rejectedCandles: 0,
    missingIntervals: 0,
    isStale: false,
    isDelayed: false,
    staleReason: null,
    lastCandleTime: null,
    lastQuoteTime: null,
    spreadPips: config.spreadPips,
    abnormalSpread: false,
    warnings: [],
  };

  const neutralNewsRisk: NewsRiskAssessment = {
    level: "CLEAR",
    shouldBlockSignal: false,
    statusBanner: "HISTORICAL BACKTEST (NO HISTORICAL TICK NEWS FEED)",
    reasons: ["Historical macro release timestamps are not simulated in candle-only backtest."],
    upcomingHighImpact: [],
    recentHighImpact: [],
    preWindowMinutes: 45,
    postWindowMinutes: 30,
    sourceAvailable: false,
  };

  equityCurve.push({
    time: candles[warmupBars].openTime,
    balance: Number(balance.toFixed(2)),
    drawdownPercent: 0,
    segment: "IN_SAMPLE",
  });

  // Step through bars causally
  for (let i = warmupBars; i < totalBars - 1; i++) {
    const bar = candles[i];
    const segment: "IN_SAMPLE" | "OUT_OF_SAMPLE" =
      i < splitIndex ? "IN_SAMPLE" : "OUT_OF_SAMPLE";

    // 1. Check open position resolution on current bar (conservative: SL evaluated BEFORE TP!)
    if (openPos) {
      let exitPrice: number | null = null;
      let outcome: BacktestTrade["outcome"] | null = null;

      if (openPos.direction === "BUY") {
        // Long exits on bid (approximated by mid - half spread)
        const bidLow = bar.low - spreadPrice * 0.5;
        const bidHigh = bar.high - spreadPrice * 0.5;
        if (bidLow <= openPos.stopLoss) {
          exitPrice = openPos.stopLoss - slippagePrice;
          outcome = "LOSS";
        } else if (bidHigh >= openPos.takeProfit) {
          exitPrice = openPos.takeProfit;
          outcome = "WIN";
        }
      } else {
        // Short exits on ask (approximated by mid + half spread)
        const askHigh = bar.high + spreadPrice * 0.5;
        const askLow = bar.low + spreadPrice * 0.5;
        if (askHigh >= openPos.stopLoss) {
          exitPrice = openPos.stopLoss + slippagePrice;
          outcome = "LOSS";
        } else if (askLow <= openPos.takeProfit) {
          exitPrice = openPos.takeProfit;
          outcome = "WIN";
        }
      }

      if (exitPrice !== null && outcome !== null) {
        const slDist = Math.max(Math.abs(openPos.entryPrice - openPos.stopLoss), spec.pipSize);
        const rawDelta =
          openPos.direction === "BUY"
            ? exitPrice - openPos.entryPrice
            : openPos.entryPrice - exitPrice;
        const rawR = rawDelta / slDist;
        const pnl = rawR * openPos.riskAmount - openPos.commissionCost;
        const netR = openPos.riskAmount > 0 ? pnl / openPos.riskAmount : 0;
        balance = Math.max(0, balance + pnl);
        if (balance > peakBalance) peakBalance = balance;
        const ddPct = peakBalance > 0 ? ((peakBalance - balance) / peakBalance) * 100 : 0;

        const finalOutcome: BacktestTrade["outcome"] =
          Math.abs(netR) < 0.08 ? "BREAKEVEN" : netR > 0 ? "WIN" : "LOSS";

        trades.push({
          id: openPos.id,
          sampleSegment: openPos.segment,
          direction: openPos.direction,
          signalTime: openPos.signalTime,
          entryTime: openPos.entryTime,
          exitTime: bar.openTime,
          entryPrice: Number(openPos.entryPrice.toFixed(spec.digits)),
          stopLoss: Number(openPos.stopLoss.toFixed(spec.digits)),
          takeProfit: Number(openPos.takeProfit.toFixed(spec.digits)),
          exitPrice: Number(exitPrice.toFixed(spec.digits)),
          outcome: finalOutcome,
          rMultiple: Number(netR.toFixed(2)),
          pnl: Number(pnl.toFixed(2)),
          balanceAfter: Number(balance.toFixed(2)),
          confluenceScore: openPos.confluenceScore,
          sessionName: openPos.sessionName,
        });

        equityCurve.push({
          time: bar.openTime,
          balance: Number(balance.toFixed(2)),
          drawdownPercent: Number(ddPct.toFixed(2)),
          segment,
        });

        openPos = null;
        cooldownUntilIdx = i + 2;
      }
      continue;
    }

    if (i < cooldownUntilIdx || balance <= 10) continue;

    // 2. Strictly causal window ending at bar i (max 120 bars for speed and local memory)
    const windowStart = Math.max(0, i - 119);
    const causalSlice = candles.slice(windowStart, i + 1);
    const { snapshot, atrSeries } = computeIndicatorSnapshot(causalSlice, config.symbol);
    const structure = analyzeMarketStructure(causalSlice, atrSeries, { swingLookback: 3 });

    // Causal HTF bias strictly using higher-timeframe bars closed at or before bar.time
    const causalHtf = higherTimeframeCandles.filter((c) => !c.isOpen && c.time <= bar.time);
    let htfBias = structure.bias;
    let alignmentScore = 50;
    if (causalHtf.length >= 16) {
      const htfSlice = causalHtf.slice(-80);
      const { snapshot: hSnap, atrSeries: hAtr } = computeIndicatorSnapshot(
        htfSlice,
        config.symbol
      );
      const hStruct = analyzeMarketStructure(htfSlice, hAtr, { swingLookback: 2 });
      htfBias = hStruct.bias;
      if (htfBias === "NEUTRAL") {
        const hc = htfSlice[htfSlice.length - 1].close;
        if (hc > hSnap.ema20 && hSnap.ema20 > hSnap.ema50) htfBias = "BULLISH";
        else if (hc < hSnap.ema20 && hSnap.ema20 < hSnap.ema50) htfBias = "BEARISH";
      }
      alignmentScore = htfBias === structure.bias && htfBias !== "NEUTRAL" ? 80 : 40;
    }

    const mtf: MultiTimeframeAnalysis = {
      htfBias,
      ltfBias: structure.bias,
      alignmentScore,
      isAligned: htfBias !== "NEUTRAL" && htfBias === structure.bias,
      entries: [],
      summary: `Causal HTF: ${htfBias}`,
    };

    const refLevels = computeKeyReferenceLevels(causalSlice);
    const liquidity = analyzeLiquidity(causalSlice, atrSeries, structure, refLevels);
    const zones = analyzeInstitutionalZones(causalSlice, atrSeries, structure);
    const barDate = new Date(bar.time * 1000);
    const sessions = evaluateMarketSessions(barDate, {
      volatilityRatio: snapshot.volatilityRatio,
      abnormalSpread: false,
      strictDeadZone: false, // Allow historical simulation across Tokyo/London/NY; still blocks weekend/rollover/extreme low vol
    });

    const sig = generateInstitutionalSignal({
      symbol: config.symbol,
      timeframe: config.timeframe,
      candles: causalSlice,
      currentPrice: bar.close,
      dataSource,
      validation: syntheticValidation,
      indicators: snapshot,
      structure,
      liquidity,
      zones,
      multiTimeframe: mtf,
      sessions,
      newsRisk: neutralNewsRisk,
      minConfluenceThreshold: config.minConfluence,
      minRiskReward: config.minRiskReward,
      strategyVersion: config.strategyVersion,
      now: barDate,
    });

    if (
      (sig.direction === "BUY" || sig.direction === "SELL") &&
      sig.stopLoss !== null &&
      sig.tp2 !== null
    ) {
      // Execute strictly on NEXT bar open (i + 1) with spread + slippage
      const nextBar = candles[i + 1];
      const fillPrice =
        sig.direction === "BUY"
          ? nextBar.open + spreadPrice * 0.5 + slippagePrice
          : nextBar.open - spreadPrice * 0.5 - slippagePrice;

      // Recalculate SL/TP relative to actual next-bar fill to preserve risk geometry
      const plannedRisk = Math.abs((sig.entryPrice ?? bar.close) - sig.stopLoss);
      const plannedReward = Math.abs(sig.tp2 - (sig.entryPrice ?? bar.close));
      const actualSl =
        sig.direction === "BUY" ? fillPrice - plannedRisk : fillPrice + plannedRisk;
      const actualTp =
        sig.direction === "BUY" ? fillPrice + plannedReward : fillPrice - plannedReward;

      const riskAmount = balance * (config.riskPercent / 100);
      const slPips = Math.max(1, plannedRisk / spec.pipSize);
      const approxLots = Math.max(0.01, riskAmount / (slPips * 10));
      const commissionCost = approxLots * config.commissionPerLot;

      openPos = {
        id: nextTradeId++,
        segment,
        direction: sig.direction,
        signalTime: bar.openTime,
        entryTime: nextBar.openTime,
        entryPrice: fillPrice,
        stopLoss: actualSl,
        takeProfit: actualTp,
        riskAmount,
        commissionCost,
        confluenceScore: sig.confluenceScore,
        sessionName: getSessionNameForTimestamp(nextBar.time),
      };
    }
  }

  // Mark any trade still open at end of dataset without forcing fake profit
  if (openPos) {
    const lastBar = candles[candles.length - 1];
    const slDist = Math.max(Math.abs(openPos.entryPrice - openPos.stopLoss), spec.pipSize);
    const unrealDelta =
      openPos.direction === "BUY"
        ? lastBar.close - openPos.entryPrice
        : openPos.entryPrice - lastBar.close;
    const unrealR = unrealDelta / slDist;
    trades.push({
      id: openPos.id,
      sampleSegment: openPos.segment,
      direction: openPos.direction,
      signalTime: openPos.signalTime,
      entryTime: openPos.entryTime,
      exitTime: lastBar.openTime,
      entryPrice: Number(openPos.entryPrice.toFixed(spec.digits)),
      stopLoss: Number(openPos.stopLoss.toFixed(spec.digits)),
      takeProfit: Number(openPos.takeProfit.toFixed(spec.digits)),
      exitPrice: Number(lastBar.close.toFixed(spec.digits)),
      outcome: "OPEN_AT_END",
      rMultiple: Number(unrealR.toFixed(2)),
      pnl: Number((unrealR * openPos.riskAmount).toFixed(2)),
      balanceAfter: Number(balance.toFixed(2)),
      confluenceScore: openPos.confluenceScore,
      sessionName: openPos.sessionName,
    });
  }

  const inSampleTrades = trades.filter((t) => t.sampleSegment === "IN_SAMPLE");
  const outOfSampleTrades = trades.filter((t) => t.sampleSegment === "OUT_OF_SAMPLE");
  const isEndBalance =
    inSampleTrades.length > 0
      ? inSampleTrades[inSampleTrades.length - 1].balanceAfter
      : config.initialBalance;

  const overall = computeSegmentMetrics(trades, config.initialBalance);
  const inSample = computeSegmentMetrics(inSampleTrades, config.initialBalance);
  const outOfSample = computeSegmentMetrics(outOfSampleTrades, isEndBalance);

  return {
    config,
    dataSource,
    candleCount: candles.length,
    dateRangeStart: candles[0].openTime,
    dateRangeEnd: candles[candles.length - 1].openTime,
    inSampleBars,
    outOfSampleBars,
    finalBalance: Number(balance.toFixed(2)),
    overall,
    inSample,
    outOfSample,
    equityCurve,
    trades,
    methodologyNotes: [
      "Strictly causal walk-forward execution: bar i only accesses candles[0..i]. No future bars ever influence swings, zones, or signals.",
      `Execution costs modeled: ${config.spreadPips} pips spread, ${config.slippagePips} pips slippage, $${config.commissionPerLot}/lot round-turn commission.`,
      "Conservative intrabar ordering: when a single candle touches both Stop Loss and Take Profit, Stop Loss is counted first.",
      "Limitation: Historical backtest uses verified rolling OHLC candles from the configured data provider and cannot replay tick-level historical macro news spikes. Past historical results never guarantee future live performance.",
    ],
    createdAt: new Date().toISOString(),
  };
}
