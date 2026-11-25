import {
  HIGHER_TIMEFRAMES,
  INSTRUMENT_SPECS,
  type AudioNarrationScript,
  type Candle,
  type ConfluenceFactor,
  type IndicatorSnapshot,
  type LiquidityAnalysis,
  type MarketDataValidation,
  type MarketStructureAnalysis,
  type MultiTimeframeAnalysis,
  type NewsRiskAssessment,
  type SessionSnapshot,
  type SupportedSymbol,
  type Timeframe,
  type TimeframeBiasEntry,
  type TradingSignal,
  type TrendBias,
  type ZoneAnalysis,
} from "@/shared/types/trading";
import { computeIndicatorSnapshot } from "./indicators";
import { analyzeMarketStructure } from "./market-structure";
import { formatKenyaDateTime } from "@/services/sessions/session-engine";

const CONFLUENCE_DISCLAIMER =
  "Structural Confluence Score (0–100) measures analytical alignment across technical, liquidity, session, and macro filters. It is NOT a probability of profit and never guarantees a winning trade.";

export function evaluateMultiTimeframe(
  symbol: SupportedSymbol,
  tfCandlesMap: Partial<Record<Timeframe, { candles: Candle[]; isAggregated: boolean }>>
): MultiTimeframeAnalysis {
  const allOrder: Timeframe[] = ["MN1", "W1", "D1", "H4", "H1", "M30", "M15", "M5", "M1"];
  const entries: TimeframeBiasEntry[] = [];

  const htfWeights: Record<Timeframe, number> = {
    MN1: 1.0,
    W1: 1.5,
    D1: 2.5,
    H4: 2.5,
    H1: 2.0,
    M30: 1.5,
    M15: 2.0,
    M5: 1.5,
    M1: 1.0,
  };

  let htfScore = 0;
  let htfWeightSum = 0;
  let ltfScore = 0;
  let ltfWeightSum = 0;

  for (const tf of allOrder) {
    const tier: "HTF" | "LTF" = HIGHER_TIMEFRAMES.includes(tf) ? "HTF" : "LTF";
    const entryData = tfCandlesMap[tf];
    if (!entryData || entryData.candles.length < 12) {
      entries.push({
        timeframe: tf,
        tier,
        bias: "NEUTRAL",
        trendStrength: "WEAK",
        latestStructure: "Unavailable",
        premiumDiscount: "EQUILIBRIUM",
        atrPips: 0,
        candleCount: entryData?.candles.length ?? 0,
        available: false,
        isAggregated: Boolean(entryData?.isAggregated),
      });
      continue;
    }

    const lookback = entryData.candles.length < 25 ? 2 : 3;
    const { snapshot, atrSeries } = computeIndicatorSnapshot(entryData.candles, symbol);
    const struct = analyzeMarketStructure(entryData.candles, atrSeries, {
      swingLookback: lookback,
    });

    // Blend structure bias with EMA alignment for higher-timeframe clarity
    let bias: TrendBias = struct.bias;
    const lastClose = entryData.candles[entryData.candles.length - 1].close;
    if (bias === "NEUTRAL") {
      if (lastClose > snapshot.ema20 && snapshot.ema20 > snapshot.ema50) bias = "BULLISH";
      else if (lastClose < snapshot.ema20 && snapshot.ema20 < snapshot.ema50) bias = "BEARISH";
    }

    const w = htfWeights[tf];
    const dirNum = bias === "BULLISH" ? 1 : bias === "BEARISH" ? -1 : 0;
    if (tier === "HTF") {
      htfScore += dirNum * w;
      htfWeightSum += w;
    } else {
      ltfScore += dirNum * w;
      ltfWeightSum += w;
    }

    entries.push({
      timeframe: tf,
      tier,
      bias,
      trendStrength: snapshot.trendStrength,
      latestStructure: struct.latestEvent
        ? `${struct.latestEvent.direction} ${struct.latestEvent.type}`
        : struct.bias !== "NEUTRAL"
          ? `${struct.bias} Trend`
          : "Range",
      premiumDiscount: struct.premiumDiscount.zone,
      atrPips: snapshot.atrPips,
      candleCount: entryData.candles.length,
      available: true,
      isAggregated: entryData.isAggregated,
    });
  }

  const htfRatio = htfWeightSum > 0 ? htfScore / htfWeightSum : 0;
  const ltfRatio = ltfWeightSum > 0 ? ltfScore / ltfWeightSum : 0;

  const htfBias: TrendBias =
    htfRatio >= 0.25 ? "BULLISH" : htfRatio <= -0.25 ? "BEARISH" : "NEUTRAL";
  const ltfBias: TrendBias =
    ltfRatio >= 0.2 ? "BULLISH" : ltfRatio <= -0.2 ? "BEARISH" : "NEUTRAL";

  const availableEntries = entries.filter((e) => e.available);
  const dominant = htfBias !== "NEUTRAL" ? htfBias : ltfBias;
  const alignedCount =
    dominant === "NEUTRAL"
      ? 0
      : availableEntries.filter((e) => e.bias === dominant).length;
  const alignmentScore =
    availableEntries.length > 0
      ? Math.round((alignedCount / availableEntries.length) * 100)
      : 0;
  const isAligned =
    htfBias !== "NEUTRAL" && (ltfBias === htfBias || ltfBias === "NEUTRAL");

  const summary = `HTF bias: ${htfBias} (${(Math.abs(htfRatio) * 100).toFixed(0)}% conviction) • LTF bias: ${ltfBias} • ${alignedCount}/${availableEntries.length} active timeframes aligned.`;

  return {
    htfBias,
    ltfBias,
    alignmentScore,
    isAligned,
    entries,
    summary,
  };
}

function roundPrice(price: number, digits: number): number {
  return Number(price.toFixed(digits));
}

export interface SignalGenerationContext {
  symbol: SupportedSymbol;
  timeframe: Timeframe;
  candles: Candle[];
  currentPrice: number;
  dataSource: string;
  validation: MarketDataValidation;
  indicators: IndicatorSnapshot;
  structure: MarketStructureAnalysis;
  liquidity: LiquidityAnalysis;
  zones: ZoneAnalysis;
  multiTimeframe: MultiTimeframeAnalysis;
  sessions: SessionSnapshot;
  newsRisk: NewsRiskAssessment;
  minConfluenceThreshold: number;
  minRiskReward: number;
  strategyVersion: string;
  now?: Date;
}

export function generateInstitutionalSignal(ctx: SignalGenerationContext): TradingSignal {
  const spec = INSTRUMENT_SPECS[ctx.symbol];
  const now = ctx.now ?? new Date();
  const timestampUtc = now.toISOString();
  const timestampKenya = formatKenyaDateTime(now);
  const atr = ctx.indicators.atr14 || spec.pipSize * 10;

  // Determine candidate direction (requires genuine structural thesis — never random)
  let candidateDirection: "BUY" | "SELL" | null = null;
  if (ctx.multiTimeframe.htfBias === "BULLISH" && ctx.structure.bias !== "BEARISH") {
    candidateDirection = "BUY";
  } else if (ctx.multiTimeframe.htfBias === "BEARISH" && ctx.structure.bias !== "BULLISH") {
    candidateDirection = "SELL";
  } else if (
    ctx.structure.latestEvent?.type === "CHoCH" &&
    ctx.structure.latestEvent.displacementConfirmed &&
    ctx.liquidity.latestSweep?.displacementAfterSweep
  ) {
    // Counter-trend reversal ONLY when liquidity sweep + CHoCH + displacement all confirm
    candidateDirection = ctx.structure.latestEvent.direction === "BULLISH" ? "BUY" : "SELL";
  } else if (ctx.multiTimeframe.htfBias === "NEUTRAL" && ctx.structure.bias !== "NEUTRAL") {
    candidateDirection = ctx.structure.bias === "BULLISH" ? "BUY" : "SELL";
  }

  const desiredBias: TrendBias =
    candidateDirection === "BUY"
      ? "BULLISH"
      : candidateDirection === "SELL"
        ? "BEARISH"
        : "NEUTRAL";

  // Compute candidate Entry / SL / TP1 / TP2 / TP3 purely from market structure & liquidity
  let entryPrice: number | null = null;
  let entryZoneLow: number | null = null;
  let entryZoneHigh: number | null = null;
  let stopLoss: number | null = null;
  let tp1: number | null = null;
  let tp2: number | null = null;
  let tp3: number | null = null;
  let riskRewardRatio: number | null = null;
  let stopLossPips: number | null = null;

  const matchingZone =
    ctx.zones.activeConfluentZone &&
    ctx.zones.activeConfluentZone.direction === desiredBias
      ? ctx.zones.activeConfluentZone
      : null;
  const matchingFvg =
    ctx.zones.activeConfluentFvg &&
    ctx.zones.activeConfluentFvg.direction === desiredBias
      ? ctx.zones.activeConfluentFvg
      : null;

  if (candidateDirection === "BUY") {
    const recentSwingLows = ctx.structure.swings.filter(
      (s) => s.type === "LOW" && s.price < ctx.currentPrice
    );
    const structuralLow =
      recentSwingLows.length > 0
        ? recentSwingLows[recentSwingLows.length - 1].price
        : ctx.currentPrice - atr * 1.5;

    // Entry zone anchors to valid OB/FVG if within 1.5 ATR below price, otherwise refined around live price
    if (matchingZone && matchingZone.high <= ctx.currentPrice + atr * 0.4 && ctx.currentPrice - matchingZone.low <= atr * 2.2) {
      entryZoneLow = roundPrice(matchingZone.low, spec.digits);
      entryZoneHigh = roundPrice(matchingZone.high, spec.digits);
      entryPrice = roundPrice(
        Math.min(ctx.currentPrice, matchingZone.high),
        spec.digits
      );
    } else if (matchingFvg && matchingFvg.high <= ctx.currentPrice + atr * 0.4 && ctx.currentPrice - matchingFvg.low <= atr * 2.2) {
      entryZoneLow = roundPrice(matchingFvg.low, spec.digits);
      entryZoneHigh = roundPrice(matchingFvg.high, spec.digits);
      entryPrice = roundPrice(Math.min(ctx.currentPrice, matchingFvg.midpoint), spec.digits);
    } else {
      entryPrice = roundPrice(ctx.currentPrice, spec.digits);
      entryZoneLow = roundPrice(ctx.currentPrice - atr * 0.25, spec.digits);
      entryZoneHigh = roundPrice(ctx.currentPrice + atr * 0.1, spec.digits);
    }

    const rawSlAnchor = Math.min(
      structuralLow,
      matchingZone ? matchingZone.low : structuralLow,
      ctx.liquidity.latestSweep?.side === "SSL"
        ? ctx.liquidity.latestSweep.sweepExtreme
        : structuralLow
    );
    const rawSl = rawSlAnchor - atr * 0.35;
    // Clamp SL distance between 0.8 ATR and 2.8 ATR to keep institutional invalidation sensible
    const slDist = Math.max(atr * 0.85, Math.min(atr * 2.8, entryPrice - rawSl));
    stopLoss = roundPrice(entryPrice - slDist, spec.digits);
    stopLossPips = Number((slDist / spec.pipSize).toFixed(1));

    // Liquidity-based Take Profits
    const bslTargets = ctx.liquidity.pools
      .filter((p) => p.type === "BSL" && p.price > entryPrice! + slDist * 1.1)
      .sort((a, b) => a.price - b.price);

    tp1 = roundPrice(
      bslTargets[0] && bslTargets[0].price >= entryPrice + slDist * 1.4
        ? Math.min(bslTargets[0].price, entryPrice + slDist * 2.2)
        : entryPrice + slDist * 1.8,
      spec.digits
    );
    tp2 = roundPrice(
      bslTargets[1] && bslTargets[1].price > tp1
        ? Math.min(bslTargets[1].price, entryPrice + slDist * 3.4)
        : entryPrice + slDist * 2.6,
      spec.digits
    );
    tp3 = roundPrice(
      Math.max(tp2 + slDist * 0.9, entryPrice + slDist * 3.8),
      spec.digits
    );
    riskRewardRatio = Number(((tp2 - entryPrice) / slDist).toFixed(2));
  } else if (candidateDirection === "SELL") {
    const recentSwingHighs = ctx.structure.swings.filter(
      (s) => s.type === "HIGH" && s.price > ctx.currentPrice
    );
    const structuralHigh =
      recentSwingHighs.length > 0
        ? recentSwingHighs[recentSwingHighs.length - 1].price
        : ctx.currentPrice + atr * 1.5;

    if (matchingZone && matchingZone.low >= ctx.currentPrice - atr * 0.4 && matchingZone.high - ctx.currentPrice <= atr * 2.2) {
      entryZoneLow = roundPrice(matchingZone.low, spec.digits);
      entryZoneHigh = roundPrice(matchingZone.high, spec.digits);
      entryPrice = roundPrice(
        Math.max(ctx.currentPrice, matchingZone.low),
        spec.digits
      );
    } else if (matchingFvg && matchingFvg.low >= ctx.currentPrice - atr * 0.4 && matchingFvg.high - ctx.currentPrice <= atr * 2.2) {
      entryZoneLow = roundPrice(matchingFvg.low, spec.digits);
      entryZoneHigh = roundPrice(matchingFvg.high, spec.digits);
      entryPrice = roundPrice(Math.max(ctx.currentPrice, matchingFvg.midpoint), spec.digits);
    } else {
      entryPrice = roundPrice(ctx.currentPrice, spec.digits);
      entryZoneLow = roundPrice(ctx.currentPrice - atr * 0.1, spec.digits);
      entryZoneHigh = roundPrice(ctx.currentPrice + atr * 0.25, spec.digits);
    }

    const rawSlAnchor = Math.max(
      structuralHigh,
      matchingZone ? matchingZone.high : structuralHigh,
      ctx.liquidity.latestSweep?.side === "BSL"
        ? ctx.liquidity.latestSweep.sweepExtreme
        : structuralHigh
    );
    const rawSl = rawSlAnchor + atr * 0.35;
    const slDist = Math.max(atr * 0.85, Math.min(atr * 2.8, rawSl - entryPrice));
    stopLoss = roundPrice(entryPrice + slDist, spec.digits);
    stopLossPips = Number((slDist / spec.pipSize).toFixed(1));

    const sslTargets = ctx.liquidity.pools
      .filter((p) => p.type === "SSL" && p.price < entryPrice! - slDist * 1.1)
      .sort((a, b) => b.price - a.price);

    tp1 = roundPrice(
      sslTargets[0] && sslTargets[0].price <= entryPrice - slDist * 1.4
        ? Math.max(sslTargets[0].price, entryPrice - slDist * 2.2)
        : entryPrice - slDist * 1.8,
      spec.digits
    );
    tp2 = roundPrice(
      sslTargets[1] && sslTargets[1].price < tp1
        ? Math.max(sslTargets[1].price, entryPrice - slDist * 3.4)
        : entryPrice - slDist * 2.6,
      spec.digits
    );
    tp3 = roundPrice(
      Math.min(tp2 - slDist * 0.9, entryPrice - slDist * 3.8),
      spec.digits
    );
    riskRewardRatio = Number(((entryPrice - tp2) / slDist).toFixed(2));
  }

  // Transparent 0-100 Confluence Scoring Engine
  const factors: ConfluenceFactor[] = [];

  // 1. Higher-Timeframe Alignment (max 18)
  if (desiredBias !== "NEUTRAL" && ctx.multiTimeframe.htfBias === desiredBias) {
    const pts = ctx.multiTimeframe.alignmentScore >= 65 ? 18 : 13;
    factors.push({
      id: "htf",
      label: "Higher-Timeframe Alignment",
      category: "MTF",
      points: pts,
      maxPoints: 18,
      status: "POSITIVE",
      reason: `HTF bias is ${ctx.multiTimeframe.htfBias} with ${ctx.multiTimeframe.alignmentScore}% multi-timeframe agreement.`,
    });
  } else if (ctx.multiTimeframe.htfBias === "NEUTRAL") {
    factors.push({
      id: "htf",
      label: "Higher-Timeframe Alignment",
      category: "MTF",
      points: 5,
      maxPoints: 18,
      status: "NEUTRAL",
      reason: "Higher timeframes are mixed/neutral; reduced directional conviction.",
    });
  } else {
    factors.push({
      id: "htf",
      label: "Higher-Timeframe Alignment",
      category: "MTF",
      points: -10,
      maxPoints: 18,
      status: "PENALTY",
      reason: `Counter-trend penalty: setup opposes ${ctx.multiTimeframe.htfBias} higher-timeframe flow.`,
    });
  }

  // 2. Market Structure BOS / CHoCH + Premium/Discount (max 16)
  const latestEvt = ctx.structure.latestEvent;
  const goodPd =
    (desiredBias === "BULLISH" && ctx.structure.premiumDiscount.zone !== "PREMIUM") ||
    (desiredBias === "BEARISH" && ctx.structure.premiumDiscount.zone !== "DISCOUNT");
  if (latestEvt && latestEvt.direction === desiredBias) {
    const pts = goodPd ? 16 : 10;
    factors.push({
      id: "structure",
      label: "Market Structure & Dealing Zone",
      category: "Structure",
      points: pts,
      maxPoints: 16,
      status: "POSITIVE",
      reason: `${latestEvt.direction} ${latestEvt.type} confirmed. Price sits in ${ctx.structure.premiumDiscount.zone} (${ctx.structure.premiumDiscount.positionPercent}% of range).`,
    });
  } else {
    factors.push({
      id: "structure",
      label: "Market Structure & Dealing Zone",
      category: "Structure",
      points: 0,
      maxPoints: 16,
      status: "NEUTRAL",
      reason: "No recent BOS or CHoCH supporting an active entry thesis.",
    });
  }

  // 3. Liquidity Sweep Confirmation (max 14 — sweep alone NEVER sufficient!)
  const sweep = ctx.liquidity.latestSweep;
  const sweepAligned =
    sweep &&
    sweep.postSweepDirection === desiredBias &&
    sweep.index >= ctx.candles.length - 16;
  if (sweepAligned && sweep.rejectionConfirmed && sweep.displacementAfterSweep) {
    factors.push({
      id: "liquidity",
      label: "Liquidity Sweep & Rejection",
      category: "Liquidity",
      points: 14,
      maxPoints: 14,
      status: "POSITIVE",
      reason: `Confirmed ${sweep.poolLabel} sweep followed by rejection and displacement.`,
    });
  } else if (sweepAligned && sweep.rejectionConfirmed) {
    factors.push({
      id: "liquidity",
      label: "Liquidity Sweep & Rejection",
      category: "Liquidity",
      points: 8,
      maxPoints: 14,
      status: "POSITIVE",
      reason: `${sweep.poolLabel} swept with rejection; awaiting stronger displacement follow-through.`,
    });
  } else {
    factors.push({
      id: "liquidity",
      label: "Liquidity Sweep & Rejection",
      category: "Liquidity",
      points: 2,
      maxPoints: 14,
      status: "NEUTRAL",
      reason: "No fresh directional liquidity sweep in the recent window.",
    });
  }

  // 4. Order Block / Institutional Zone Quality (max 12)
  if (matchingZone && matchingZone.isValidContext) {
    const pts = matchingZone.qualityScore >= 75 ? 12 : 8;
    factors.push({
      id: "orderblock",
      label: "Order Block / Institutional Zone",
      category: "Zones",
      points: pts,
      maxPoints: 12,
      status: "POSITIVE",
      reason: `Context-validated ${matchingZone.kind.replace("_", " ")} (Quality ${matchingZone.qualityScore}/100).`,
    });
  } else {
    factors.push({
      id: "orderblock",
      label: "Order Block / Institutional Zone",
      category: "Zones",
      points: 0,
      maxPoints: 12,
      status: "NEUTRAL",
      reason: "No context-validated Order Block / Breaker / Supply-Demand zone aligned with bias.",
    });
  }

  // 5. Fair Value Gap Quality (max 10)
  if (matchingFvg && matchingFvg.isValidContext) {
    factors.push({
      id: "fvg",
      label: "Fair Value Gap / Imbalance",
      category: "Zones",
      points: matchingFvg.qualityScore >= 75 ? 10 : 7,
      maxPoints: 10,
      status: "POSITIVE",
      reason: `Open ${matchingFvg.direction} ${matchingFvg.kind} (${matchingFvg.sizeToAtr}x ATR, Quality ${matchingFvg.qualityScore}/100).`,
    });
  } else {
    factors.push({
      id: "fvg",
      label: "Fair Value Gap / Imbalance",
      category: "Zones",
      points: 0,
      maxPoints: 10,
      status: "NEUTRAL",
      reason: "No qualifying Fair Value Gap or Inverse FVG supporting the entry.",
    });
  }

  // 6. Displacement & Momentum (max 10)
  const dispAligned =
    ctx.structure.hasRecentDisplacement &&
    ctx.structure.recentDisplacementDirection === desiredBias;
  const momAligned =
    (desiredBias === "BULLISH" && ctx.indicators.momentumScore >= 18) ||
    (desiredBias === "BEARISH" && ctx.indicators.momentumScore <= -18);

  if (dispAligned && momAligned) {
    factors.push({
      id: "displacement",
      label: "Market Displacement & Momentum",
      category: "Momentum",
      points: 10,
      maxPoints: 10,
      status: "POSITIVE",
      reason: `Strong ${desiredBias.toLowerCase()} displacement paired with aligned momentum (${ctx.indicators.momentumScore}).`,
    });
  } else if (dispAligned || momAligned) {
    factors.push({
      id: "displacement",
      label: "Market Displacement & Momentum",
      category: "Momentum",
      points: 6,
      maxPoints: 10,
      status: "POSITIVE",
      reason: dispAligned
        ? "Recent displacement detected; momentum stabilizing."
        : `Directional momentum aligned (${ctx.indicators.momentumScore}); no fresh large displacement bar.`,
    });
  } else {
    factors.push({
      id: "displacement",
      label: "Market Displacement & Momentum",
      category: "Momentum",
      points: 0,
      maxPoints: 10,
      status: "NEUTRAL",
      reason: "Lack of institutional displacement or directional momentum confirmation.",
    });
  }

  // 7. Entry Confirmation (LTF Candlestick / Trend Strength) (max 8)
  const confirmingPattern = ctx.indicators.recentPatterns
    .slice(-4)
    .find((p) => p.bias === desiredBias && p.significance !== "LOW");
  if (confirmingPattern && ctx.indicators.adx14 >= 18) {
    factors.push({
      id: "entry_confirm",
      label: "Entry Confirmation & Trend Strength",
      category: "Confirmation",
      points: 8,
      maxPoints: 8,
      status: "POSITIVE",
      reason: `${confirmingPattern.name} confirmed with ADX ${ctx.indicators.adx14} (${ctx.indicators.trendStrength}).`,
    });
  } else if (confirmingPattern || ctx.indicators.adx14 >= 22) {
    factors.push({
      id: "entry_confirm",
      label: "Entry Confirmation & Trend Strength",
      category: "Confirmation",
      points: 4,
      maxPoints: 8,
      status: "POSITIVE",
      reason: confirmingPattern
        ? `Candlestick confirmation (${confirmingPattern.name}), moderate ADX (${ctx.indicators.adx14}).`
        : `Trend strength active (ADX ${ctx.indicators.adx14}), awaiting decisive reversal candle.`,
    });
  } else {
    factors.push({
      id: "entry_confirm",
      label: "Entry Confirmation & Trend Strength",
      category: "Confirmation",
      points: 0,
      maxPoints: 8,
      status: "NEUTRAL",
      reason: "No high-significance candlestick entry confirmation yet.",
    });
  }

  // 8. Session & Volatility Conditions (max 6)
  if (ctx.sessions.deadZone.isDeadZone) {
    factors.push({
      id: "session",
      label: "Session & Volatility Regime",
      category: "Session",
      points: -15,
      maxPoints: 6,
      status: "PENALTY",
      reason: `Dead Zone active: ${ctx.sessions.deadZone.reasons[0] || "Illiquid conditions."}`,
    });
  } else if (
    ctx.sessions.volatilityRegime === "PEAK" ||
    ctx.sessions.volatilityRegime === "HIGH"
  ) {
    factors.push({
      id: "session",
      label: "Session & Volatility Regime",
      category: "Session",
      points: 6,
      maxPoints: 6,
      status: "POSITIVE",
      reason: `${ctx.sessions.primarySession} active (${ctx.sessions.volatilityRegime} institutional liquidity; ATR ${ctx.indicators.atrPips} pips).`,
    });
  } else {
    factors.push({
      id: "session",
      label: "Session & Volatility Regime",
      category: "Session",
      points: 3,
      maxPoints: 6,
      status: "NEUTRAL",
      reason: `${ctx.sessions.primarySession} session (${ctx.sessions.volatilityRegime} volatility).`,
    });
  }

  // 9. News Risk Assessment (bonus 0 / penalty up to -20)
  if (ctx.newsRisk.shouldBlockSignal) {
    factors.push({
      id: "news",
      label: "Macro News Protection",
      category: "News",
      points: -20,
      maxPoints: 0,
      status: "PENALTY",
      reason: ctx.newsRisk.reasons[0] || "High-impact news window active.",
    });
  } else if (ctx.newsRisk.level === "CAUTION") {
    factors.push({
      id: "news",
      label: "Macro News Protection",
      category: "News",
      points: -5,
      maxPoints: 0,
      status: "PENALTY",
      reason: ctx.newsRisk.reasons[0] || "Upcoming high-impact news within 2 hours.",
    });
  } else {
    factors.push({
      id: "news",
      label: "Macro News Protection",
      category: "News",
      points: 0,
      maxPoints: 0,
      status: "POSITIVE",
      reason: "No blocking high-impact economic releases within configured risk windows.",
    });
  }

  // 10. Risk-to-Reward Suitability (max 6)
  if (riskRewardRatio !== null && riskRewardRatio >= ctx.minRiskReward) {
    factors.push({
      id: "rr",
      label: "Risk-to-Reward Suitability",
      category: "Risk",
      points: 6,
      maxPoints: 6,
      status: "POSITIVE",
      reason: `Projected 1:${riskRewardRatio} R:R to TP2 exceeds minimum 1:${ctx.minRiskReward} threshold.`,
    });
  } else {
    factors.push({
      id: "rr",
      label: "Risk-to-Reward Suitability",
      category: "Risk",
      points: -5,
      maxPoints: 6,
      status: "PENALTY",
      reason: `Risk-to-Reward (${riskRewardRatio ?? "N/A"}) below minimum 1:${ctx.minRiskReward} requirement.`,
    });
  }

  const rawScore = factors.reduce((sum, f) => sum + f.points, 0);
  const confluenceScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  // Strict Signal Gating (Never force trades!)
  let direction: TradingSignal["direction"] = "WAIT";
  let headline = "NO VALID SETUP — WAIT FOR CONFIRMATION";

  const hasStructuralContext = Boolean(
    (latestEvt && latestEvt.direction === desiredBias) ||
      matchingZone ||
      matchingFvg ||
      (sweepAligned && sweep?.displacementAfterSweep)
  );

  if (!ctx.validation.isValid || ctx.candles.length < 20) {
    direction = "NO_TRADE";
    headline = "NO TRADE — DATA STALE OR UNAVAILABLE";
  } else if (ctx.sessions.deadZone.isDeadZone) {
    direction = "NO_TRADE";
    headline = "NO TRADE — DEAD ZONE";
  } else if (ctx.newsRisk.shouldBlockSignal) {
    direction = "WAIT";
    headline = "WAIT — HIGH NEWS RISK";
  } else if (
    candidateDirection &&
    hasStructuralContext &&
    confluenceScore >= ctx.minConfluenceThreshold &&
    riskRewardRatio !== null &&
    riskRewardRatio >= ctx.minRiskReward
  ) {
    direction = candidateDirection;
    headline = `${candidateDirection} SETUP CONFIRMED — CONFLUENCE ${confluenceScore}/100`;
  } else {
    direction = "WAIT";
    headline = "NO VALID SETUP — WAIT FOR CONFIRMATION";
  }

  // Build explicit invalidation conditions
  const invalidationConditions: string[] = [];
  if (direction === "BUY" && stopLoss !== null) {
    invalidationConditions.push(
      `Candle close below Stop Loss (${stopLoss.toFixed(spec.digits)}) invalidates bullish structural protection.`
    );
    invalidationConditions.push(
      "Bearish CHoCH with displacement on the execution timeframe cancels pending bullish retracement."
    );
  } else if (direction === "SELL" && stopLoss !== null) {
    invalidationConditions.push(
      `Candle close above Stop Loss (${stopLoss.toFixed(spec.digits)}) invalidates bearish structural protection.`
    );
    invalidationConditions.push(
      "Bullish CHoCH with displacement on the execution timeframe cancels pending bearish retracement."
    );
  } else {
    invalidationConditions.push(
      `Requires confluence ≥ ${ctx.minConfluenceThreshold}/100, active non-dead-zone session, clear news window, and confirmed BOS/CHoCH + zone or displacement.`
    );
  }
  invalidationConditions.push(
    "Unscheduled central-bank intervention or abnormal spread expansion above instrument limits."
  );

  const ltfConfirmation =
    confirmingPattern
      ? `${ctx.timeframe} ${confirmingPattern.name} • LTF bias: ${ctx.multiTimeframe.ltfBias} • ADX ${ctx.indicators.adx14}`
      : `${ctx.timeframe} LTF bias: ${ctx.multiTimeframe.ltfBias} • ADX ${ctx.indicators.adx14} (awaiting stronger candlestick trigger)`;

  // Only expose executable Entry/SL/TP prices when direction is BUY or SELL
  const isActionable = direction === "BUY" || direction === "SELL";

  return {
    instrument: ctx.symbol,
    timeframe: ctx.timeframe,
    direction,
    headline,
    entryPrice: isActionable ? entryPrice : null,
    entryZoneLow: isActionable ? entryZoneLow : null,
    entryZoneHigh: isActionable ? entryZoneHigh : null,
    stopLoss: isActionable ? stopLoss : null,
    tp1: isActionable ? tp1 : null,
    tp2: isActionable ? tp2 : null,
    tp3: isActionable ? tp3 : null,
    stopLossPips: isActionable ? stopLossPips : null,
    riskRewardRatio: isActionable ? riskRewardRatio : null,
    htfBias: ctx.multiTimeframe.htfBias,
    ltfConfirmation,
    confluenceScore,
    minThreshold: ctx.minConfluenceThreshold,
    confluenceDisclaimer: CONFLUENCE_DISCLAIMER,
    confluenceFactors: factors,
    marketStructureExplanation: `${ctx.structure.sequenceSummary}. Price sits in the ${ctx.structure.premiumDiscount.zone} zone (${ctx.structure.premiumDiscount.positionPercent}% of dealing range).`,
    liquidityExplanation: ctx.liquidity.summary,
    zoneExplanation: ctx.zones.summary,
    newsRiskAssessment: `${ctx.newsRisk.statusBanner}. ${ctx.newsRisk.reasons.join(" ")}`,
    invalidationConditions,
    timestampUtc,
    timestampKenya,
    dataSource: ctx.dataSource,
    sessionName: ctx.sessions.primarySession,
    strategyVersion: ctx.strategyVersion,
  };
}

export function buildNarrationScript(
  symbol: SupportedSymbol,
  signal: TradingSignal,
  structure: MarketStructureAnalysis,
  liquidity: LiquidityAnalysis,
  zones: ZoneAnalysis,
  sessions: SessionSnapshot,
  newsRisk: NewsRiskAssessment
): AudioNarrationScript {
  const spec = INSTRUMENT_SPECS[symbol];
  const d = spec.digits;

  const directionText = `${symbol} on the ${signal.timeframe} timeframe is showing a ${signal.htfBias.toLowerCase()} higher-timeframe bias during the ${sessions.primarySession} session at ${sessions.kenyaTimeFormatted}. ${structure.sequenceSummary}.`;

  const liquidityText = liquidity.latestSweep
    ? `Liquidity analysis: ${liquidity.latestSweep.description}`
    : `Liquidity analysis: No recent stop-hunt sweep confirmed. ${liquidity.nearestBSL ? `Nearest buy-side liquidity sits at ${liquidity.nearestBSL.price.toFixed(d)}.` : ""} ${liquidity.nearestSSL ? `Nearest sell-side liquidity sits at ${liquidity.nearestSSL.price.toFixed(d)}.` : ""}`;

  const setupText =
    signal.direction === "BUY" || signal.direction === "SELL"
      ? `Signal status: ${signal.direction} setup validated with a structural confluence score of ${signal.confluenceScore} out of 100. ${zones.summary}`
      : `Signal status: ${signal.headline}. Structural confluence is ${signal.confluenceScore} out of 100 against the minimum threshold of ${signal.minThreshold}. ${zones.summary}`;

  const entryLevelsText =
    signal.direction === "BUY" || signal.direction === "SELL"
      ? `Entry reference is ${signal.entryPrice?.toFixed(d)}, with stop loss placed at ${signal.stopLoss?.toFixed(d)} (${signal.stopLossPips} pips). Take Profit 1 is ${signal.tp1?.toFixed(d)}, Take Profit 2 is ${signal.tp2?.toFixed(d)}, and Take Profit 3 is ${signal.tp3?.toFixed(d)}, representing a 1 to ${signal.riskRewardRatio} risk-to-reward ratio to Target 2.`
      : `Entry conditions: WHITE AI is not forcing a trade. Wait for confirmed structure alignment, liquidity displacement, and a clean retracement inside a validated zone before considering execution.`;

  const invalidationText = `Invalidation and macro risk: ${signal.invalidationConditions[0]} News status is ${newsRisk.statusBanner}. Remember, WHITE AI provides analytical intelligence only and never executes automatic trades.`;

  const sections = [
    { id: "direction", title: "Market Direction & Structure", text: directionText, durationSec: 5 },
    { id: "liquidity", title: "Liquidity & Sweeps", text: liquidityText, durationSec: 5 },
    { id: "setup", title: "Setup & Institutional Zones", text: setupText, durationSec: 5 },
    { id: "levels", title: "Entry, Stop Loss & Targets", text: entryLevelsText, durationSec: 5 },
    { id: "risk", title: "Invalidation & News Risk", text: invalidationText, durationSec: 5 },
  ];

  return {
    fullScript: sections.map((s) => s.text).join(" "),
    sections,
  };
}
