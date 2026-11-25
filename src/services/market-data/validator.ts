import {
  INSTRUMENT_SPECS,
  TIMEFRAME_SECONDS,
  type Candle,
  type MarketDataValidation,
  type QuoteTick,
  type SupportedSymbol,
  type Timeframe,
} from "@/shared/types/trading";

export function validateAndSanitizeCandles(
  rawCandles: Candle[],
  symbol: SupportedSymbol,
  timeframe: Timeframe,
  quote: QuoteTick | null,
  isDelayed: boolean,
  delayNote: string | null,
  nowMs: number = Date.now()
): { candles: Candle[]; validation: MarketDataValidation } {
  const spec = INSTRUMENT_SPECS[symbol];
  const warnings: string[] = [];
  let rejectedCandles = 0;

  // Deduplicate by timestamp and validate OHLC invariants
  const byTime = new Map<number, Candle>();
  for (const c of rawCandles) {
    const finite =
      Number.isFinite(c.time) &&
      c.time > 0 &&
      Number.isFinite(c.open) &&
      Number.isFinite(c.high) &&
      Number.isFinite(c.low) &&
      Number.isFinite(c.close) &&
      c.open > 0 &&
      c.high > 0 &&
      c.low > 0 &&
      c.close > 0;

    if (!finite) {
      rejectedCandles++;
      continue;
    }

    const maxOC = Math.max(c.open, c.close);
    const minOC = Math.min(c.open, c.close);
    // Allow tiny floating point tolerance
    if (c.high + 1e-9 < maxOC || c.low - 1e-9 > minOC || c.high < c.low) {
      rejectedCandles++;
      continue;
    }

    // Reject implausible single-candle spike (>20% move in a single FX/Gold bar)
    if ((c.high - c.low) / c.open > 0.25) {
      rejectedCandles++;
      continue;
    }

    byTime.set(c.time, {
      ...c,
      high: Math.max(c.high, maxOC),
      low: Math.min(c.low, minOC),
    });
  }

  const candles = Array.from(byTime.values()).sort((a, b) => a.time - b.time);

  if (rejectedCandles > 0) {
    warnings.push(`Filtered ${rejectedCandles} malformed or invalid OHLC bar(s).`);
  }

  // Detect missing intervals (ignoring Forex weekend closure Fri 21:00 UTC - Sun 21:00 UTC)
  const expectedStep = TIMEFRAME_SECONDS[timeframe];
  let missingIntervals = 0;
  if (timeframe !== "W1" && timeframe !== "MN1" && candles.length >= 2) {
    for (let i = 1; i < candles.length; i++) {
      const diff = candles[i].time - candles[i - 1].time;
      if (diff > expectedStep * 1.5) {
        // Check if gap spans weekend
        const prevDate = new Date(candles[i - 1].time * 1000);
        const currDate = new Date(candles[i].time * 1000);
        const prevDay = prevDate.getUTCDay();
        const currDay = currDate.getUTCDay();
        const spansWeekend =
          (prevDay === 5 && (currDay === 0 || currDay === 1)) ||
          (prevDay === 6 && (currDay === 0 || currDay === 1)) ||
          (timeframe === "D1" && diff <= 86400 * 3.2);
        if (!spansWeekend) {
          missingIntervals += Math.max(1, Math.round(diff / expectedStep) - 1);
        }
      }
    }
  }

  if (missingIntervals > 0) {
    warnings.push(
      `Detected ${missingIntervals} missing ${timeframe} interval(s) outside standard weekend closure.`
    );
  }

  // Stale detection
  const lastCandle = candles.length > 0 ? candles[candles.length - 1] : null;
  const lastCandleTime = lastCandle ? lastCandle.openTime : null;
  const lastQuoteTime = quote ? quote.timestamp : null;

  let isStale = false;
  let staleReason: string | null = null;

  if (candles.length < 20) {
    isStale = true;
    staleReason = `Insufficient historical bars (${candles.length} received; minimum 20 required).`;
    warnings.push(staleReason);
  } else if (lastCandle) {
    const ageSeconds = Math.max(0, Math.floor(nowMs / 1000) - lastCandle.time);
    const maxAcceptableAge =
      quote?.marketState === "closed"
        ? Math.max(expectedStep * 4, 86400 * 3.5)
        : Math.max(expectedStep * 3, 600);

    if (ageSeconds > maxAcceptableAge) {
      isStale = true;
      staleReason = `Latest ${timeframe} candle is ${Math.round(ageSeconds / 60)} minutes old.`;
      warnings.push(`Stale candle data: ${staleReason}`);
    }
  }

  if (quote?.marketState === "closed") {
    warnings.push("Market is currently closed — displaying last verified quote.");
  } else if (quote?.stale) {
    isStale = true;
    staleReason = `Quote feed flagged stale (${quote.quoteAgeSeconds}s old).`;
    warnings.push(staleReason);
  }

  if (isDelayed && delayNote) {
    warnings.push(delayNote);
  }

  // Spread validation
  const spreadPips = quote ? quote.spreadPips : null;
  const abnormalSpread =
    spreadPips !== null && spreadPips > spec.maxNormalSpreadPips;
  if (abnormalSpread && spreadPips !== null) {
    warnings.push(
      `Abnormal spread detected: ${spreadPips.toFixed(1)} pips (normal max ${spec.maxNormalSpreadPips} pips).`
    );
  }

  return {
    candles,
    validation: {
      isValid: candles.length >= 20 && !isStale,
      candleCount: candles.length,
      rejectedCandles,
      missingIntervals,
      isStale,
      isDelayed,
      staleReason,
      lastCandleTime,
      lastQuoteTime,
      spreadPips,
      abnormalSpread,
      warnings,
    },
  };
}

/**
 * Mathematically aggregate daily candles into Weekly (Monday UTC) or Monthly (1st of month UTC) candles.
 */
export function aggregateDailyCandles(
  dailyCandles: Candle[],
  target: "W1" | "MN1"
): Candle[] {
  if (dailyCandles.length === 0) return [];
  const sorted = [...dailyCandles].sort((a, b) => a.time - b.time);
  const buckets = new Map<number, Candle>();

  for (const bar of sorted) {
    const d = new Date(bar.time * 1000);
    let bucketTime: number;
    if (target === "W1") {
      const day = d.getUTCDay(); // 0=Sun..6=Sat
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const monday = new Date(
        Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diffToMonday, 0, 0, 0)
      );
      bucketTime = Math.floor(monday.getTime() / 1000);
    } else {
      const firstOfMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0));
      bucketTime = Math.floor(firstOfMonth.getTime() / 1000);
    }

    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, {
        time: bucketTime,
        openTime: new Date(bucketTime * 1000).toISOString(),
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
        tickVolume: bar.tickVolume,
        isOpen: bar.isOpen,
      });
    } else {
      existing.high = Math.max(existing.high, bar.high);
      existing.low = Math.min(existing.low, bar.low);
      existing.close = bar.close;
      existing.volume += bar.volume;
      existing.tickVolume += bar.tickVolume;
      existing.isOpen = existing.isOpen || bar.isOpen;
    }
  }

  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}
