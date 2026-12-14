
import { getDb } from "@/db";
import { signals } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  SUPPORTED_SYMBOLS,
  type SupportedSymbol,
} from "@/shared/types/trading";
import { getVerifiedCandles } from "@/services/market-data";

type MonitorResult = {
  checked: number;
  tp1Recorded: number;
  tp2Recorded: number;
  wins: number;
  losses: number;
  skipped: number;
};

export async function monitorSignalOutcomes(): Promise<MonitorResult> {
  const result: MonitorResult = {
    checked: 0,
    tp1Recorded: 0,
    tp2Recorded: 0,
    wins: 0,
    losses: 0,
    skipped: 0,
  };

  const db = await getDb();

  const openSignals = await db
    .select()
    .from(signals)
    .where(eq(signals.outcome, "OPEN"))
    .limit(200);

  if (openSignals.length === 0) {
    return result;
  }

  const validSymbols = new Set<string>(SUPPORTED_SYMBOLS);

  const symbols = [
    ...new Set(
      openSignals
        .map((signal) => signal.instrument)
        .filter((symbol) => validSymbols.has(symbol))
    ),
  ] as SupportedSymbol[];

  // Fetch one verified M1 candle feed per instrument.
  const candleFeeds = await Promise.all(
    symbols.map(async (symbol) => {
      const feed = await getVerifiedCandles(symbol, "M1", "biquote", 300);
      return [symbol, feed] as const;
    })
  );

  const candlesBySymbol = new Map(candleFeeds);

  for (const signal of openSignals) {
    result.checked++;

    if (
      !validSymbols.has(signal.instrument) ||
      !signal.entryPrice ||
      !signal.stopLoss ||
      signal.tp3 == null ||
      !signal.createdAt ||
      (signal.direction !== "BUY" && signal.direction !== "SELL")
    ) {
      result.skipped++;
      continue;
    }

    const feed = candlesBySymbol.get(
      signal.instrument as SupportedSymbol
    );

    // Never resolve signals using invalid or stale market data.
    if (
      !feed ||
      feed.error ||
      !feed.validation.isValid ||
      feed.validation.isStale
    ) {
      result.skipped++;
      continue;
    }

    const createdAtSeconds = Math.floor(
      new Date(signal.createdAt).getTime() / 1000
    );

    const candles = feed.candles
      .filter(
        (candle) =>
          !candle.isOpen &&
          candle.time >= createdAtSeconds
      )
      .sort((a, b) => a.time - b.time);

    if (candles.length === 0) {
      result.skipped++;
      continue;
    }

    let tp1HitAt = signal.tp1HitAt ?? null;
    let tp2HitAt = signal.tp2HitAt ?? null;

    let finalOutcome: "WIN" | "LOSS" | null = null;
    let finalTime: Date | null = null;
    let ambiguous = false;

    for (const candle of candles) {
      const candleTime = new Date(candle.time * 1000);

      const stopHit =
        signal.direction === "BUY"
          ? candle.low <= signal.stopLoss
          : candle.high >= signal.stopLoss;

      const tp3Hit =
        signal.direction === "BUY"
          ? candle.high >= signal.tp3
          : candle.low <= signal.tp3;

      const tp1Hit =
        signal.tp1 != null &&
        (signal.direction === "BUY"
          ? candle.high >= signal.tp1
          : candle.low <= signal.tp1);

      const tp2Hit =
        signal.tp2 != null &&
        (signal.direction === "BUY"
          ? candle.high >= signal.tp2
          : candle.low <= signal.tp2);

      if (!tp1HitAt && tp1Hit) {
        tp1HitAt = candleTime;
        result.tp1Recorded++;
      }

      if (!tp2HitAt && tp2Hit) {
        tp2HitAt = candleTime;
        result.tp2Recorded++;
      }

      // If both final levels occur in one candle,
      // their actual order cannot be verified.
      if (stopHit && tp3Hit) {
        ambiguous = true;
        break;
      }

      if (tp3Hit) {
        finalOutcome = "WIN";
        finalTime = candleTime;
        break;
      }

      if (stopHit) {
        finalOutcome = "LOSS";
        finalTime = candleTime;
        break;
      }
    }

    if (ambiguous) {
      result.skipped++;
      continue;
    }

    const updateData: {
      tp1HitAt?: Date;
      tp2HitAt?: Date;
      outcome?: string;
      outcomeR?: number;
      resolvedAt?: Date;
    } = {};

    if (!signal.tp1HitAt && tp1HitAt) {
      updateData.tp1HitAt = tp1HitAt;
    }

    if (!signal.tp2HitAt && tp2HitAt) {
      updateData.tp2HitAt = tp2HitAt;
    }

    if (finalOutcome && finalTime) {
      updateData.outcome = finalOutcome;
      updateData.resolvedAt = finalTime;

      if (finalOutcome === "LOSS") {
        updateData.outcomeR = -1;
        result.losses++;
      } else {
        const risk =
          signal.direction === "BUY"
            ? signal.entryPrice - signal.stopLoss
            : signal.stopLoss - signal.entryPrice;

        const reward =
          signal.direction === "BUY"
            ? signal.tp3 - signal.entryPrice
            : signal.entryPrice - signal.tp3;

        if (risk <= 0 || reward <= 0) {
          result.skipped++;
          continue;
        }

        updateData.outcomeR = reward / risk;
        result.wins++;
      }
    }

    if (Object.keys(updateData).length > 0) {
      await db
        .update(signals)
        .set(updateData)
        .where(eq(signals.id, signal.id));
    }
  }

  return result;
}
