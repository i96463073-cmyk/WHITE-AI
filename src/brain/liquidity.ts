import type {
  Candle,
  KeyReferenceLevels,
  LiquidityAnalysis,
  LiquidityPool,
  LiquiditySweep,
  MarketStructureAnalysis,
  TrendBias,
} from "@/shared/types/trading";

function getLocalHour(timestampSec: number, timeZone: string): number {
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    hour12: false,
  }).format(new Date(timestampSec * 1000));
  const h = Number(formatted);
  return h === 24 ? 0 : h;
}

/**
 * Compute Previous Day High/Low, Previous Week High/Low, and most recent Asian, London, and NY session ranges.
 */
export function computeKeyReferenceLevels(
  primaryCandles: Candle[],
  dailyCandles?: Candle[],
  weeklyCandles?: Candle[],
  intradayCandles?: Candle[]
): KeyReferenceLevels {
  const levels: KeyReferenceLevels = {
    pdh: null,
    pdl: null,
    pwh: null,
    pwl: null,
    asianHigh: null,
    asianLow: null,
    asianStartTime: null,
    asianEndTime: null,
    londonHigh: null,
    londonLow: null,
    londonStartTime: null,
    londonEndTime: null,
    nyHigh: null,
    nyLow: null,
    nyStartTime: null,
    nyEndTime: null,
  };

  // Previous Day High / Low from closed D1 bars
  if (dailyCandles && dailyCandles.length >= 2) {
    const closedDaily = dailyCandles.filter((c) => !c.isOpen);
    const prevDay =
      closedDaily.length >= 1
        ? closedDaily[closedDaily.length - 1]
        : dailyCandles[dailyCandles.length - 2];
    if (prevDay) {
      levels.pdh = prevDay.high;
      levels.pdl = prevDay.low;
    }
  } else if (primaryCandles.length > 0) {
    // Fallback from primary candles by UTC date
    const lastDayStr = new Date(
      primaryCandles[primaryCandles.length - 1].time * 1000
    )
      .toISOString()
      .slice(0, 10);
    const priorBars = primaryCandles.filter(
      (c) => new Date(c.time * 1000).toISOString().slice(0, 10) < lastDayStr
    );
    if (priorBars.length > 0) {
      const prevDayStr = new Date(priorBars[priorBars.length - 1].time * 1000)
        .toISOString()
        .slice(0, 10);
      const prevDayBars = priorBars.filter(
        (c) => new Date(c.time * 1000).toISOString().slice(0, 10) === prevDayStr
      );
      if (prevDayBars.length > 0) {
        levels.pdh = Math.max(...prevDayBars.map((c) => c.high));
        levels.pdl = Math.min(...prevDayBars.map((c) => c.low));
      }
    }
  }

  // Previous Week High / Low from W1 bars
  if (weeklyCandles && weeklyCandles.length >= 2) {
    const closedWeekly = weeklyCandles.filter((c) => !c.isOpen);
    const prevWeek =
      closedWeekly.length >= 1
        ? closedWeekly[closedWeekly.length - 1]
        : weeklyCandles[weeklyCandles.length - 2];
    if (prevWeek) {
      levels.pwh = prevWeek.high;
      levels.pwl = prevWeek.low;
    }
  }

  // Session highs/lows from intraday bars (last 48 hours)
  const sessionSource =
    intradayCandles && intradayCandles.length >= 10 ? intradayCandles : primaryCandles;
  if (sessionSource.length > 0) {
    const latestTime = sessionSource[sessionSource.length - 1].time;
    const recent36h = sessionSource.filter((c) => c.time >= latestTime - 36 * 3600);

    const asianBars: Candle[] = [];
    const londonBars: Candle[] = [];
    const nyBars: Candle[] = [];

    // Collect most recent contiguous block per session
    for (const c of recent36h) {
      const tokyoH = getLocalHour(c.time, "Asia/Tokyo");
      const londonH = getLocalHour(c.time, "Europe/London");
      const nyH = getLocalHour(c.time, "America/New_York");
      if (tokyoH >= 9 && tokyoH < 18) asianBars.push(c);
      if (londonH >= 8 && londonH < 17) londonBars.push(c);
      if (nyH >= 8 && nyH < 17) nyBars.push(c);
    }

    const latestContiguous = (bars: Candle[]): Candle[] => {
      if (bars.length === 0) return [];
      const out: Candle[] = [bars[bars.length - 1]];
      for (let i = bars.length - 2; i >= 0; i--) {
        if (bars[i + 1].time - bars[i].time <= 4 * 3600) {
          out.unshift(bars[i]);
        } else {
          break;
        }
      }
      return out;
    };

    const lastAsian = latestContiguous(asianBars);
    if (lastAsian.length > 0) {
      levels.asianHigh = Math.max(...lastAsian.map((b) => b.high));
      levels.asianLow = Math.min(...lastAsian.map((b) => b.low));
      levels.asianStartTime = lastAsian[0].time;
      levels.asianEndTime = lastAsian[lastAsian.length - 1].time;
    }

    const lastLondon = latestContiguous(londonBars);
    if (lastLondon.length > 0) {
      levels.londonHigh = Math.max(...lastLondon.map((b) => b.high));
      levels.londonLow = Math.min(...lastLondon.map((b) => b.low));
      levels.londonStartTime = lastLondon[0].time;
      levels.londonEndTime = lastLondon[lastLondon.length - 1].time;
    }

    const lastNy = latestContiguous(nyBars);
    if (lastNy.length > 0) {
      levels.nyHigh = Math.max(...lastNy.map((b) => b.high));
      levels.nyLow = Math.min(...lastNy.map((b) => b.low));
      levels.nyStartTime = lastNy[0].time;
      levels.nyEndTime = lastNy[lastNy.length - 1].time;
    }
  }

  return levels;
}

export function analyzeLiquidity(
  candles: Candle[],
  atrSeries: number[],
  structure: MarketStructureAnalysis,
  referenceLevels: KeyReferenceLevels
): LiquidityAnalysis {
  if (candles.length < 10) {
    return {
      pools: [],
      equalHighs: [],
      equalLows: [],
      sweeps: [],
      latestSweep: null,
      referenceLevels,
      nearestBSL: null,
      nearestSSL: null,
      summary: "Insufficient bars for liquidity analysis.",
    };
  }

  const lastCandle = candles[candles.length - 1];
  const currentPrice = lastCandle.close;
  const lastAtr = atrSeries[atrSeries.length - 1] || 0.0001;
  const eqTolerance = lastAtr * 0.3;

  const pools: LiquidityPool[] = [];
  const equalHighs: LiquidityPool[] = [];
  const equalLows: LiquidityPool[] = [];

  // 1. Detect Equal Highs (BSL) and Equal Lows (SSL) from confirmed swings
  const swingHighs = structure.swings.filter((s) => s.type === "HIGH");
  const swingLows = structure.swings.filter((s) => s.type === "LOW");

  const usedHigh = new Set<number>();
  for (let i = 0; i < swingHighs.length; i++) {
    if (usedHigh.has(i)) continue;
    const group = [swingHighs[i]];
    for (let j = i + 1; j < swingHighs.length; j++) {
      if (Math.abs(swingHighs[j].price - swingHighs[i].price) <= eqTolerance) {
        group.push(swingHighs[j]);
        usedHigh.add(j);
      }
    }
    const maxPrice = Math.max(...group.map((g) => g.price));
    const startTime = group[0].time;
    const pool: LiquidityPool = {
      id: group.length >= 2 ? `eqh-${startTime}` : `sh-${startTime}`,
      type: "BSL",
      category: group.length >= 2 ? "EQH" : "SWING_HIGH",
      price: maxPrice,
      touches: group.length,
      swept: false,
      sweptAtTime: null,
      startTime,
      label: group.length >= 2 ? `EQH (${group.length}x BSL)` : "Swing High BSL",
    };
    pools.push(pool);
    if (group.length >= 2) equalHighs.push(pool);
  }

  const usedLow = new Set<number>();
  for (let i = 0; i < swingLows.length; i++) {
    if (usedLow.has(i)) continue;
    const group = [swingLows[i]];
    for (let j = i + 1; j < swingLows.length; j++) {
      if (Math.abs(swingLows[j].price - swingLows[i].price) <= eqTolerance) {
        group.push(swingLows[j]);
        usedLow.add(j);
      }
    }
    const minPrice = Math.min(...group.map((g) => g.price));
    const startTime = group[0].time;
    const pool: LiquidityPool = {
      id: group.length >= 2 ? `eql-${startTime}` : `sl-${startTime}`,
      type: "SSL",
      category: group.length >= 2 ? "EQL" : "SWING_LOW",
      price: minPrice,
      touches: group.length,
      swept: false,
      sweptAtTime: null,
      startTime,
      label: group.length >= 2 ? `EQL (${group.length}x SSL)` : "Swing Low SSL",
    };
    pools.push(pool);
    if (group.length >= 2) equalLows.push(pool);
  }

  // 2. Add institutional reference levels (PDH/PDL, PWH/PWL, Session H/L)
  const firstVisibleTime = candles[Math.max(0, candles.length - 60)].time;
  const addRefPool = (
    price: number | null,
    type: "BSL" | "SSL",
    category: LiquidityPool["category"],
    label: string,
    startTime: number | null = firstVisibleTime
  ) => {
    if (price === null || !Number.isFinite(price)) return;
    pools.push({
      id: `ref-${category.toLowerCase()}`,
      type,
      category,
      price,
      touches: 1,
      swept: false,
      sweptAtTime: null,
      startTime: startTime ?? firstVisibleTime,
      label,
    });
  };

  addRefPool(referenceLevels.pdh, "BSL", "PDH", "PDH (Prev Day High)");
  addRefPool(referenceLevels.pdl, "SSL", "PDL", "PDL (Prev Day Low)");
  addRefPool(referenceLevels.pwh, "BSL", "PWH", "PWH (Prev Week High)");
  addRefPool(referenceLevels.pwl, "SSL", "PWL", "PWL (Prev Week Low)");
  addRefPool(referenceLevels.asianHigh, "BSL", "ASIAN_HIGH", "Asian High", referenceLevels.asianStartTime);
  addRefPool(referenceLevels.asianLow, "SSL", "ASIAN_LOW", "Asian Low", referenceLevels.asianStartTime);
  addRefPool(referenceLevels.londonHigh, "BSL", "LONDON_HIGH", "London High", referenceLevels.londonStartTime);
  addRefPool(referenceLevels.londonLow, "SSL", "LONDON_LOW", "London Low", referenceLevels.londonStartTime);
  addRefPool(referenceLevels.nyHigh, "BSL", "NY_HIGH", "NY High", referenceLevels.nyStartTime);
  addRefPool(referenceLevels.nyLow, "SSL", "NY_LOW", "NY Low", referenceLevels.nyStartTime);

  // 3. Detect Liquidity Sweeps, Stop Hunts, Rejection & Displacement after Sweep
  const sweeps: LiquiditySweep[] = [];
  const lookbackStart = Math.max(2, candles.length - 25);

  for (const pool of pools) {
    for (let i = lookbackStart; i < candles.length; i++) {
      const c = candles[i];
      if (c.time <= pool.startTime) continue;
      const atr = atrSeries[i] || lastAtr;
      const range = Math.max(c.high - c.low, 1e-9);

      if (pool.type === "BSL" && c.high > pool.price) {
        pool.swept = true;
        pool.sweptAtTime = c.time;

        // Stop hunt / rejection: wick broke above BSL, closed back below level
        const rejectedClose = c.close < pool.price;
        const upperWickRatio = (c.high - Math.max(c.open, c.close)) / range;
        const rejectionConfirmed = rejectedClose && upperWickRatio >= 0.3;

        // Check displacement within 1..3 bars after sweep (causal — never exceeds candles.length - 1)
        let displacementAfterSweep = false;
        for (let k = i; k <= Math.min(candles.length - 1, i + 3); k++) {
          const b = candles[k];
          const bAtr = atrSeries[k] || atr;
          if (b.close < b.open && b.open - b.close >= bAtr * 1.15) {
            displacementAfterSweep = true;
            break;
          }
        }

        if (rejectedClose) {
          const postSweepDirection: TrendBias =
            rejectionConfirmed || displacementAfterSweep ? "BEARISH" : "NEUTRAL";
          sweeps.push({
            poolId: pool.id,
            poolLabel: pool.label,
            side: "BSL",
            sweptLevel: pool.price,
            sweepExtreme: c.high,
            closePrice: c.close,
            index: i,
            time: c.time,
            isStopHunt: rejectionConfirmed,
            rejectionConfirmed,
            displacementAfterSweep,
            postSweepDirection,
            description: `Swept ${pool.label} (${pool.price.toFixed(5)}) with close back inside.${
              displacementAfterSweep
                ? " Bearish displacement confirmed post-sweep."
                : " Awaiting bearish displacement confirmation."
            }`,
          });
          break;
        }
      }

      if (pool.type === "SSL" && c.low < pool.price) {
        pool.swept = true;
        pool.sweptAtTime = c.time;

        const rejectedClose = c.close > pool.price;
        const lowerWickRatio = (Math.min(c.open, c.close) - c.low) / range;
        const rejectionConfirmed = rejectedClose && lowerWickRatio >= 0.3;

        let displacementAfterSweep = false;
        for (let k = i; k <= Math.min(candles.length - 1, i + 3); k++) {
          const b = candles[k];
          const bAtr = atrSeries[k] || atr;
          if (b.close > b.open && b.close - b.open >= bAtr * 1.15) {
            displacementAfterSweep = true;
            break;
          }
        }

        if (rejectedClose) {
          const postSweepDirection: TrendBias =
            rejectionConfirmed || displacementAfterSweep ? "BULLISH" : "NEUTRAL";
          sweeps.push({
            poolId: pool.id,
            poolLabel: pool.label,
            side: "SSL",
            sweptLevel: pool.price,
            sweepExtreme: c.low,
            closePrice: c.close,
            index: i,
            time: c.time,
            isStopHunt: rejectionConfirmed,
            rejectionConfirmed,
            displacementAfterSweep,
            postSweepDirection,
            description: `Swept ${pool.label} (${pool.price.toFixed(5)}) with close back inside.${
              displacementAfterSweep
                ? " Bullish displacement confirmed post-sweep."
                : " Awaiting bullish displacement confirmation."
            }`,
          });
          break;
        }
      }
    }
  }

  sweeps.sort((a, b) => a.index - b.index);
  const latestSweep = sweeps[sweeps.length - 1] || null;

  // Nearest unswept BSL above current price and SSL below current price
  const bslAbove = pools
    .filter((p) => p.type === "BSL" && p.price > currentPrice)
    .sort((a, b) => a.price - b.price);
  const sslBelow = pools
    .filter((p) => p.type === "SSL" && p.price < currentPrice)
    .sort((a, b) => b.price - a.price);

  const nearestBSL = bslAbove[0] || null;
  const nearestSSL = sslBelow[0] || null;

  const summary = latestSweep
    ? `${latestSweep.description} Nearest resting targets: BSL ${nearestBSL ? nearestBSL.label : "none"}, SSL ${nearestSSL ? nearestSSL.label : "none"}.`
    : `No confirmed stop-hunt sweep in recent bars. Resting liquidity: ${equalHighs.length} EQH, ${equalLows.length} EQL. Nearest BSL: ${nearestBSL ? nearestBSL.label : "none"}, SSL: ${nearestSSL ? nearestSSL.label : "none"}.`;

  return {
    pools: pools.slice(-18),
    equalHighs: equalHighs.slice(-6),
    equalLows: equalLows.slice(-6),
    sweeps: sweeps.slice(-8),
    latestSweep,
    referenceLevels,
    nearestBSL,
    nearestSSL,
    summary,
  };
}
