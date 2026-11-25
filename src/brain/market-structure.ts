import type {
  Candle,
  DisplacementEvent,
  MarketStructureAnalysis,
  PremiumDiscountZone,
  StructureEvent,
  SupportResistanceLevel,
  SwingPoint,
  TrendBias,
  Trendline,
} from "@/shared/types/trading";

/**
 * Strictly causal fractal swing detector:
 * A swing at index i is only confirmed when i + rightBars <= candles.length - 1.
 * No future bars beyond candles.length - 1 are ever referenced.
 */
export function detectCausalSwings(
  candles: Candle[],
  atrSeries: number[],
  lookback = 3
): SwingPoint[] {
  const swings: SwingPoint[] = [];
  if (candles.length < lookback * 2 + 1) return swings;

  for (let i = lookback; i < candles.length - lookback; i++) {
    const curr = candles[i];
    let isSwingHigh = true;
    let isSwingLow = true;

    for (let j = 1; j <= lookback; j++) {
      if (candles[i - j].high >= curr.high || candles[i + j].high > curr.high) {
        isSwingHigh = false;
      }
      if (candles[i - j].low <= curr.low || candles[i + j].low < curr.low) {
        isSwingLow = false;
      }
      if (!isSwingHigh && !isSwingLow) break;
    }

    if (isSwingHigh) {
      swings.push({
        index: i,
        time: curr.time,
        price: curr.high,
        type: "HIGH",
        label: "SH",
      });
    }
    if (isSwingLow) {
      swings.push({
        index: i,
        time: curr.time,
        price: curr.low,
        type: "LOW",
        label: "SL",
      });
    }
  }

  // Filter consecutive same-type swings to keep the most extreme pivot
  const alternating: SwingPoint[] = [];
  for (const s of swings) {
    if (alternating.length === 0) {
      alternating.push(s);
      continue;
    }
    const last = alternating[alternating.length - 1];
    if (last.type === s.type) {
      if (s.type === "HIGH" && s.price > last.price) {
        alternating[alternating.length - 1] = s;
      } else if (s.type === "LOW" && s.price < last.price) {
        alternating[alternating.length - 1] = s;
      }
    } else {
      alternating.push(s);
    }
  }

  // Label HH / LH / EQH and HL / LL / EQL
  let lastHigh: SwingPoint | null = null;
  let lastLow: SwingPoint | null = null;

  for (const s of alternating) {
    const atr = atrSeries[s.index] || 0.0001;
    const eqTol = atr * 0.25;
    if (s.type === "HIGH") {
      if (!lastHigh) {
        s.label = "SH";
      } else if (Math.abs(s.price - lastHigh.price) <= eqTol) {
        s.label = "EQH";
      } else if (s.price > lastHigh.price) {
        s.label = "HH";
      } else {
        s.label = "LH";
      }
      lastHigh = s;
    } else {
      if (!lastLow) {
        s.label = "SL";
      } else if (Math.abs(s.price - lastLow.price) <= eqTol) {
        s.label = "EQL";
      } else if (s.price > lastLow.price) {
        s.label = "HL";
      } else {
        s.label = "LL";
      }
      lastLow = s;
    }
  }

  return alternating;
}

export function detectDisplacements(
  candles: Candle[],
  atrSeries: number[],
  atrMultiplier = 1.3
): DisplacementEvent[] {
  const events: DisplacementEvent[] = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const atr = atrSeries[i] || 0.0001;
    const body = Math.abs(c.close - c.open);
    const range = c.high - c.low;
    if (range <= 0) continue;

    const bodyToAtr = body / atr;
    const rangeToAtr = range / atr;
    if (bodyToAtr >= atrMultiplier && body / range >= 0.62) {
      events.push({
        index: i,
        time: c.time,
        direction: c.close > c.open ? "BULLISH" : "BEARISH",
        bodyToAtr: Number(bodyToAtr.toFixed(2)),
        rangeToAtr: Number(rangeToAtr.toFixed(2)),
        high: c.high,
        low: c.low,
      });
    }
  }
  return events;
}

function computeSupportResistance(
  swings: SwingPoint[],
  currentPrice: number,
  atr: number
): SupportResistanceLevel[] {
  if (swings.length === 0 || atr <= 0) return [];
  const clusterTol = atr * 0.55;
  const clusters: { prices: number[]; lastTouchTime: number }[] = [];

  for (const s of swings.slice(-30)) {
    let matched = false;
    for (const cl of clusters) {
      const avg = cl.prices.reduce((a, b) => a + b, 0) / cl.prices.length;
      if (Math.abs(s.price - avg) <= clusterTol) {
        cl.prices.push(s.price);
        cl.lastTouchTime = Math.max(cl.lastTouchTime, s.time);
        matched = true;
        break;
      }
    }
    if (!matched) {
      clusters.push({ prices: [s.price], lastTouchTime: s.time });
    }
  }

  return clusters
    .map((cl) => {
      const avg = cl.prices.reduce((a, b) => a + b, 0) / cl.prices.length;
      const touches = cl.prices.length;
      const type: SupportResistanceLevel["type"] =
        Math.abs(avg - currentPrice) <= atr * 0.3
          ? "PIVOT"
          : avg > currentPrice
            ? "RESISTANCE"
            : "SUPPORT";
      return {
        price: avg,
        type,
        touches,
        strength: Math.min(100, touches * 28 + 20),
        lastTouchTime: cl.lastTouchTime,
      };
    })
    .sort((a, b) => b.strength - a.strength || Math.abs(a.price - currentPrice) - Math.abs(b.price - currentPrice))
    .slice(0, 6);
}

function computeTrendlines(swings: SwingPoint[], lastCandle: Candle): Trendline[] {
  const lines: Trendline[] = [];
  const recentLows = swings.filter((s) => s.type === "LOW").slice(-4);
  const recentHighs = swings.filter((s) => s.type === "HIGH").slice(-4);

  // Ascending trendline connecting rising swing lows
  for (let i = recentLows.length - 1; i >= 1; i--) {
    const p2 = recentLows[i];
    const p1 = recentLows[i - 1];
    if (p2.price > p1.price && p2.time > p1.time) {
      // Project linearly slightly to last candle time if unbroken
      const slope = (p2.price - p1.price) / (p2.time - p1.time);
      const projected = p2.price + slope * (lastCandle.time - p2.time);
      if (lastCandle.close >= projected * 0.995) {
        lines.push({
          type: "ASCENDING",
          startTime: p1.time,
          startPrice: p1.price,
          endTime: lastCandle.time,
          endPrice: projected,
          touches: 2,
        });
        break;
      }
    }
  }

  // Descending trendline connecting falling swing highs
  for (let i = recentHighs.length - 1; i >= 1; i--) {
    const p2 = recentHighs[i];
    const p1 = recentHighs[i - 1];
    if (p2.price < p1.price && p2.time > p1.time) {
      const slope = (p2.price - p1.price) / (p2.time - p1.time);
      const projected = p2.price + slope * (lastCandle.time - p2.time);
      if (lastCandle.close <= projected * 1.005) {
        lines.push({
          type: "DESCENDING",
          startTime: p1.time,
          startPrice: p1.price,
          endTime: lastCandle.time,
          endPrice: projected,
          touches: 2,
        });
        break;
      }
    }
  }

  return lines;
}

export function analyzeMarketStructure(
  candles: Candle[],
  atrSeries: number[],
  options?: { swingLookback?: number; atrDisplacementMultiplier?: number }
): MarketStructureAnalysis {
  const lookback = options?.swingLookback ?? 3;
  const dispMult = options?.atrDisplacementMultiplier ?? 1.3;

  if (candles.length < 15) {
    const fallbackPrice = candles[candles.length - 1]?.close || 0;
    return {
      bias: "NEUTRAL",
      swings: [],
      structureEvents: [],
      latestEvent: null,
      displacements: [],
      hasRecentDisplacement: false,
      recentDisplacementDirection: "NEUTRAL",
      premiumDiscount: {
        rangeHigh: fallbackPrice,
        rangeLow: fallbackPrice,
        equilibrium: fallbackPrice,
        oteHigh: fallbackPrice,
        oteLow: fallbackPrice,
        currentPrice: fallbackPrice,
        positionPercent: 50,
        zone: "EQUILIBRIUM",
      },
      supportResistance: [],
      trendlines: [],
      sequenceSummary: "Insufficient bars for market structure evaluation.",
    };
  }

  const swings = detectCausalSwings(candles, atrSeries, lookback);
  const displacements = detectDisplacements(candles, atrSeries, dispMult);
  const displacementIndexSet = new Set(displacements.map((d) => d.index));

  // Causal BOS / CHoCH walk-forward across bars
  const structureEvents: StructureEvent[] = [];
  let currentTrend: TrendBias = "NEUTRAL";
  let activeSwingHigh: SwingPoint | null = null;
  let activeSwingLow: SwingPoint | null = null;
  const brokenHighIndices = new Set<number>();
  const brokenLowIndices = new Set<number>();

  // Index swings by confirmation bar (swing.index + lookback) for zero look-ahead
  const swingsConfirmedAt = new Map<number, SwingPoint[]>();
  for (const s of swings) {
    const confirmBar = s.index + lookback;
    const arr = swingsConfirmedAt.get(confirmBar) || [];
    arr.push(s);
    swingsConfirmedAt.set(confirmBar, arr);
  }

  for (let i = 0; i < candles.length; i++) {
    const newlyConfirmed = swingsConfirmedAt.get(i);
    if (newlyConfirmed) {
      for (const s of newlyConfirmed) {
        if (s.type === "HIGH") activeSwingHigh = s;
        else activeSwingLow = s;
      }
    }

    const c = candles[i];
    const hasDisp =
      displacementIndexSet.has(i) ||
      (i > 0 && displacementIndexSet.has(i - 1));

    // Bullish break: candle closes strictly above active swing high
    if (
      activeSwingHigh &&
      !brokenHighIndices.has(activeSwingHigh.index) &&
      c.close > activeSwingHigh.price
    ) {
      brokenHighIndices.add(activeSwingHigh.index);
      const eventType: "BOS" | "CHoCH" =
        currentTrend === "BEARISH" ? "CHoCH" : "BOS";
      currentTrend = "BULLISH";
      structureEvents.push({
        index: i,
        time: c.time,
        price: c.close,
        brokenLevel: activeSwingHigh.price,
        type: eventType,
        direction: "BULLISH",
        displacementConfirmed: hasDisp,
        description:
          eventType === "CHoCH"
            ? `Bullish CHoCH: candle closed above prior swing high (${activeSwingHigh.price.toFixed(5)}).`
            : `Bullish BOS: continuation close above swing high (${activeSwingHigh.price.toFixed(5)}).`,
      });
    }

    // Bearish break: candle closes strictly below active swing low
    if (
      activeSwingLow &&
      !brokenLowIndices.has(activeSwingLow.index) &&
      c.close < activeSwingLow.price
    ) {
      brokenLowIndices.add(activeSwingLow.index);
      const eventType: "BOS" | "CHoCH" =
        currentTrend === "BULLISH" ? "CHoCH" : "BOS";
      currentTrend = "BEARISH";
      structureEvents.push({
        index: i,
        time: c.time,
        price: c.close,
        brokenLevel: activeSwingLow.price,
        type: eventType,
        direction: "BEARISH",
        displacementConfirmed: hasDisp,
        description:
          eventType === "CHoCH"
            ? `Bearish CHoCH: candle closed below prior swing low (${activeSwingLow.price.toFixed(5)}).`
            : `Bearish BOS: continuation close below swing low (${activeSwingLow.price.toFixed(5)}).`,
      });
    }
  }

  // Dealing range for Premium / Discount / Equilibrium
  const recentWindow = candles.slice(-50);
  const recentSwings = swings.slice(-6);
  const swingHighs = recentSwings.filter((s) => s.type === "HIGH");
  const swingLows = recentSwings.filter((s) => s.type === "LOW");

  const rangeHigh =
    swingHighs.length > 0
      ? Math.max(...swingHighs.map((s) => s.price))
      : Math.max(...recentWindow.map((c) => c.high));
  const rangeLow =
    swingLows.length > 0
      ? Math.min(...swingLows.map((s) => s.price))
      : Math.min(...recentWindow.map((c) => c.low));

  const lastCandle = candles[candles.length - 1];
  const currentPrice = lastCandle.close;
  const span = Math.max(rangeHigh - rangeLow, 1e-9);
  const equilibrium = rangeLow + span * 0.5;
  const positionPercent = Number(
    Math.max(0, Math.min(100, ((currentPrice - rangeLow) / span) * 100)).toFixed(1)
  );

  const zone: PremiumDiscountZone["zone"] =
    positionPercent >= 54
      ? "PREMIUM"
      : positionPercent <= 46
        ? "DISCOUNT"
        : "EQUILIBRIUM";

  // Optimal Trade Entry (61.8% - 79% retracement relative to trend bias)
  const oteHigh =
    currentTrend === "BEARISH"
      ? rangeLow + span * 0.79
      : rangeHigh - span * 0.618;
  const oteLow =
    currentTrend === "BEARISH"
      ? rangeLow + span * 0.618
      : rangeHigh - span * 0.79;

  const lastAtr = atrSeries[atrSeries.length - 1] || 0.0001;
  const supportResistance = computeSupportResistance(swings, currentPrice, lastAtr);
  const trendlines = computeTrendlines(swings, lastCandle);

  const recentDisplacements = displacements.filter(
    (d) => d.index >= candles.length - 10
  );
  const latestDisp = recentDisplacements[recentDisplacements.length - 1] || null;
  const latestEvent = structureEvents[structureEvents.length - 1] || null;

  // Determine final structural bias (combine BOS/CHoCH sequence + swing labels)
  let bias: TrendBias = currentTrend;
  const recentLabels = swings.slice(-4).map((s) => s.label);
  const bullVotes = recentLabels.filter((l) => l === "HH" || l === "HL").length;
  const bearVotes = recentLabels.filter((l) => l === "LH" || l === "LL").length;

  if (bias === "NEUTRAL") {
    if (bullVotes >= 2 && bearVotes === 0) bias = "BULLISH";
    else if (bearVotes >= 2 && bullVotes === 0) bias = "BEARISH";
  }

  const sequenceSummary =
    recentLabels.length > 0
      ? `Swing sequence [${recentLabels.join(" → ")}]${latestEvent ? ` • Latest: ${latestEvent.direction} ${latestEvent.type}` : ""}`
      : "Consolidating structure — awaiting confirmed swing break.";

  return {
    bias,
    swings: swings.slice(-24),
    structureEvents: structureEvents.slice(-12),
    latestEvent,
    displacements: displacements.slice(-12),
    hasRecentDisplacement: Boolean(latestDisp),
    recentDisplacementDirection: latestDisp ? latestDisp.direction : "NEUTRAL",
    premiumDiscount: {
      rangeHigh,
      rangeLow,
      equilibrium,
      oteHigh: Math.max(oteHigh, oteLow),
      oteLow: Math.min(oteHigh, oteLow),
      currentPrice,
      positionPercent,
      zone,
    },
    supportResistance,
    trendlines,
    sequenceSummary,
  };
}
