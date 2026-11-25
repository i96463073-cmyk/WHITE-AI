import {
  INSTRUMENT_SPECS,
  type Candle,
  type CandlePattern,
  type IndicatorSnapshot,
  type SupportedSymbol,
} from "@/shared/types/trading";

export function computeEmaSeries(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const ema: number[] = new Array(values.length);
  ema[0] = values[0];
  for (let i = 1; i < values.length; i++) {
    ema[i] = values[i] * k + ema[i - 1] * (1 - k);
  }
  return ema;
}

export function computeAtrSeries(candles: Candle[], period = 14): number[] {
  if (candles.length === 0) return [];
  const tr: number[] = new Array(candles.length);
  tr[0] = candles[0].high - candles[0].low;
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    tr[i] = Math.max(
      c.high - c.low,
      Math.abs(c.high - prevClose),
      Math.abs(c.low - prevClose)
    );
  }

  const atr: number[] = new Array(candles.length);
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    if (i < period) {
      sum += tr[i];
      atr[i] = sum / (i + 1);
    } else {
      atr[i] = (atr[i - 1] * (period - 1) + tr[i]) / period;
    }
  }
  return atr;
}

export function computeRsi(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) avgGain += diff;
    else avgLoss += Math.abs(diff);
  }
  avgGain /= period;
  avgLoss /= period;

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export function computeAdx(
  candles: Candle[],
  period = 14
): { adx: number; plusDI: number; minusDI: number } {
  if (candles.length < period * 2) {
    return { adx: 15, plusDI: 20, minusDI: 20 };
  }

  const tr: number[] = [];
  const plusDm: number[] = [];
  const minusDm: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i];
    const prev = candles[i - 1];
    const upMove = curr.high - prev.high;
    const downMove = prev.low - curr.low;
    plusDm.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDm.push(downMove > upMove && downMove > 0 ? downMove : 0);
    tr.push(
      Math.max(
        curr.high - curr.low,
        Math.abs(curr.high - prev.close),
        Math.abs(curr.low - prev.close)
      )
    );
  }

  let smoothTr = tr.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothPlus = plusDm.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothMinus = minusDm.slice(0, period).reduce((a, b) => a + b, 0);

  const dxList: number[] = [];
  let lastPlusDI = 0;
  let lastMinusDI = 0;

  for (let i = period; i < tr.length; i++) {
    smoothTr = smoothTr - smoothTr / period + tr[i];
    smoothPlus = smoothPlus - smoothPlus / period + plusDm[i];
    smoothMinus = smoothMinus - smoothMinus / period + minusDm[i];

    const pdi = smoothTr > 0 ? (100 * smoothPlus) / smoothTr : 0;
    const mdi = smoothTr > 0 ? (100 * smoothMinus) / smoothTr : 0;
    const denom = pdi + mdi;
    const dx = denom > 0 ? (100 * Math.abs(pdi - mdi)) / denom : 0;
    dxList.push(dx);
    lastPlusDI = pdi;
    lastMinusDI = mdi;
  }

  if (dxList.length === 0) {
    return { adx: 15, plusDI: lastPlusDI, minusDI: lastMinusDI };
  }

  let adx =
    dxList.slice(0, Math.min(period, dxList.length)).reduce((a, b) => a + b, 0) /
    Math.min(period, dxList.length);

  for (let i = period; i < dxList.length; i++) {
    adx = (adx * (period - 1) + dxList[i]) / period;
  }

  return {
    adx: Number(adx.toFixed(1)),
    plusDI: Number(lastPlusDI.toFixed(1)),
    minusDI: Number(lastMinusDI.toFixed(1)),
  };
}

export function detectCandlestickPatterns(
  candles: Candle[],
  atrSeries: number[]
): CandlePattern[] {
  const patterns: CandlePattern[] = [];
  const start = Math.max(2, candles.length - 15);
  const end = candles.length - 1; // Inspect up to most recent closed/open bar

  for (let i = start; i <= end; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    const prev2 = candles[i - 2];
    const atr = atrSeries[i] || 0.0001;

    const range = c.high - c.low;
    if (range <= 0) continue;
    const body = Math.abs(c.close - c.open);
    const upperWick = c.high - Math.max(c.open, c.close);
    const lowerWick = Math.min(c.open, c.close) - c.low;
    const isBull = c.close > c.open;
    const isBear = c.close < c.open;

    const prevBody = Math.abs(prev.close - prev.open);
    const prevBull = prev.close > prev.open;
    const prevBear = prev.close < prev.open;

    // 1. Bullish / Bearish Engulfing
    if (
      isBull &&
      prevBear &&
      c.close >= prev.open &&
      c.open <= prev.close &&
      body > prevBody * 1.05 &&
      body >= atr * 0.5
    ) {
      patterns.push({
        index: i,
        time: c.time,
        name: "Bullish Engulfing",
        bias: "BULLISH",
        significance: "HIGH",
      });
    } else if (
      isBear &&
      prevBull &&
      c.open >= prev.close &&
      c.close <= prev.open &&
      body > prevBody * 1.05 &&
      body >= atr * 0.5
    ) {
      patterns.push({
        index: i,
        time: c.time,
        name: "Bearish Engulfing",
        bias: "BEARISH",
        significance: "HIGH",
      });
    }

    // 2. Institutional Displacement Candle (Marubozu-like impulse)
    if (body >= atr * 1.35 && body / range >= 0.7) {
      patterns.push({
        index: i,
        time: c.time,
        name: isBull ? "Bullish Displacement Impulse" : "Bearish Displacement Impulse",
        bias: isBull ? "BULLISH" : "BEARISH",
        significance: "HIGH",
      });
    }

    // 3. Pin Bars / Hammer / Shooting Star
    if (lowerWick >= body * 2.1 && upperWick <= range * 0.22 && range >= atr * 0.7) {
      patterns.push({
        index: i,
        time: c.time,
        name: "Bullish Rejection Pin Bar",
        bias: "BULLISH",
        significance: "MEDIUM",
      });
    } else if (upperWick >= body * 2.1 && lowerWick <= range * 0.22 && range >= atr * 0.7) {
      patterns.push({
        index: i,
        time: c.time,
        name: "Bearish Rejection Pin Bar",
        bias: "BEARISH",
        significance: "MEDIUM",
      });
    }

    // 4. Morning / Evening Star
    const prev2Body = Math.abs(prev2.close - prev2.open);
    const prev2Range = prev2.high - prev2.low;
    if (
      prev2.close < prev2.open &&
      prev2Body >= atr * 0.6 &&
      prevBody <= prev2Body * 0.4 &&
      isBull &&
      c.close > prev2.open - prev2Body * 0.45 &&
      prev2Range > 0
    ) {
      patterns.push({
        index: i,
        time: c.time,
        name: "Morning Star Reversal",
        bias: "BULLISH",
        significance: "HIGH",
      });
    } else if (
      prev2.close > prev2.open &&
      prev2Body >= atr * 0.6 &&
      prevBody <= prev2Body * 0.4 &&
      isBear &&
      c.close < prev2.open + prev2Body * 0.45 &&
      prev2Range > 0
    ) {
      patterns.push({
        index: i,
        time: c.time,
        name: "Evening Star Reversal",
        bias: "BEARISH",
        significance: "HIGH",
      });
    }

    // 5. Indecision Doji
    if (body / range <= 0.12 && range >= atr * 0.45) {
      patterns.push({
        index: i,
        time: c.time,
        name: "Indecision Doji",
        bias: "NEUTRAL",
        significance: "LOW",
      });
    }
  }

  return patterns.slice(-8);
}

export function computeIndicatorSnapshot(
  candles: Candle[],
  symbol: SupportedSymbol
): { snapshot: IndicatorSnapshot; atrSeries: number[] } {
  const spec = INSTRUMENT_SPECS[symbol];
  if (candles.length === 0) {
    return {
      atrSeries: [],
      snapshot: {
        atr14: 0,
        atrPips: 0,
        atrBaseline: 0,
        volatilityRatio: 1,
        volatilityState: "NORMAL",
        ema20: 0,
        ema50: 0,
        ema200: null,
        rsi14: 50,
        adx14: 0,
        plusDI: 0,
        minusDI: 0,
        trendStrength: "WEAK",
        momentumScore: 0,
        recentPatterns: [],
      },
    };
  }

  const closes = candles.map((c) => c.close);
  const atrSeries = computeAtrSeries(candles, 14);
  const ema20Series = computeEmaSeries(closes, 20);
  const ema50Series = computeEmaSeries(closes, 50);
  const ema200Series = closes.length >= 120 ? computeEmaSeries(closes, 200) : null;

  const lastIdx = candles.length - 1;
  const atr14 = atrSeries[lastIdx];
  const baselineWindow = atrSeries.slice(Math.max(0, lastIdx - 60), lastIdx + 1);
  const atrBaseline =
    baselineWindow.reduce((a, b) => a + b, 0) / Math.max(1, baselineWindow.length);
  const volatilityRatio = atrBaseline > 0 ? atr14 / atrBaseline : 1;

  const volatilityState: IndicatorSnapshot["volatilityState"] =
    volatilityRatio < 0.6
      ? "LOW"
      : volatilityRatio <= 1.45
        ? "NORMAL"
        : volatilityRatio <= 2.15
          ? "HIGH"
          : "EXTREME";

  const rsi14 = Number(computeRsi(closes, 14).toFixed(1));
  const { adx, plusDI, minusDI } = computeAdx(candles, 14);
  const trendStrength: IndicatorSnapshot["trendStrength"] =
    adx >= 28 ? "STRONG" : adx >= 18 ? "MODERATE" : "WEAK";

  // Momentum score (-100 to +100): combine 5-bar ROC normalized by ATR + RSI offset + EMA alignment
  const lookbackIdx = Math.max(0, lastIdx - 5);
  const rocAtr = atr14 > 0 ? (closes[lastIdx] - closes[lookbackIdx]) / (atr14 * 2.5) : 0;
  const rsiComponent = (rsi14 - 50) / 50;
  const emaComponent =
    closes[lastIdx] > ema20Series[lastIdx] && ema20Series[lastIdx] > ema50Series[lastIdx]
      ? 0.35
      : closes[lastIdx] < ema20Series[lastIdx] && ema20Series[lastIdx] < ema50Series[lastIdx]
        ? -0.35
        : 0;

  const rawMomentum = (rocAtr * 0.45 + rsiComponent * 0.35 + emaComponent) * 100;
  const momentumScore = Math.max(-100, Math.min(100, Math.round(rawMomentum)));

  const recentPatterns = detectCandlestickPatterns(candles, atrSeries);

  return {
    atrSeries,
    snapshot: {
      atr14,
      atrPips: Number((atr14 / spec.pipSize).toFixed(1)),
      atrBaseline,
      volatilityRatio: Number(volatilityRatio.toFixed(2)),
      volatilityState,
      ema20: ema20Series[lastIdx],
      ema50: ema50Series[lastIdx],
      ema200: ema200Series ? ema200Series[lastIdx] : null,
      rsi14,
      adx14: adx,
      plusDI,
      minusDI,
      trendStrength,
      momentumScore,
      recentPatterns,
    },
  };
}
