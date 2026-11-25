import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { signals } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { computeLivePerformance } from "@/brain/performance-review";
import {
  ALL_TIMEFRAMES,
  SUPPORTED_SYMBOLS,
} from "@/shared/types/trading";

export const dynamic = "force-dynamic";

const createSignalSchema = z.object({
  instrument: z.enum(SUPPORTED_SYMBOLS),
  timeframe: z.enum(ALL_TIMEFRAMES),
  direction: z.enum(["BUY", "SELL", "WAIT", "NO_TRADE"]),
  headline: z.string().min(1).max(240),
  entryPrice: z.number().nullable(),
  entryZoneLow: z.number().nullable(),
  entryZoneHigh: z.number().nullable(),
  stopLoss: z.number().nullable(),
  tp1: z.number().nullable(),
  tp2: z.number().nullable(),
  tp3: z.number().nullable(),
  riskRewardRatio: z.number().nullable(),
  htfBias: z.enum(["BULLISH", "BEARISH", "NEUTRAL"]),
  ltfConfirmation: z.string().max(300),
  confluenceScore: z.number().int().min(0).max(100),
  confluenceFactors: z.array(z.any()),
  marketConditions: z.record(z.string(), z.any()),
  structureExplanation: z.string(),
  liquidityExplanation: z.string(),
  zoneExplanation: z.string(),
  newsRiskAssessment: z.string(),
  invalidationConditions: z.array(z.string()),
  sessionName: z.string().min(1).max(80),
  strategyVersion: z.string().min(1).max(40),
  dataSource: z.string().min(1).max(160),
});

export async function GET() {
  try {
    const rows = await db
      .select()
      .from(signals)
      .orderBy(desc(signals.createdAt))
      .limit(200);

    const performance = computeLivePerformance(rows);

    return NextResponse.json({
      ok: true,
      signals: rows,
      performance,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to fetch signal history";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createSignalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Invalid signal payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    // Duplicate-signal protection: 30-minute bucket per instrument + timeframe + direction + rounded entry
    const bucket30m = Math.floor(Date.now() / (30 * 60 * 1000));
    const entryTag = data.entryPrice !== null ? data.entryPrice.toFixed(4) : "none";
    const dedupeKey = `${data.instrument}:${data.timeframe}:${data.direction}:${entryTag}:${bucket30m}`;

    const existing = await db
      .select()
      .from(signals)
      .where(eq(signals.dedupeKey, dedupeKey))
      .limit(1);

    if (existing.length > 0) {
      return NextResponse.json(
        {
          ok: true,
          duplicate: true,
          message: "Signal already recorded within the current 30-minute window.",
          signal: existing[0],
        },
        { status: 200 }
      );
    }

    const [inserted] = await db
      .insert(signals)
      .values({
        dedupeKey,
        instrument: data.instrument,
        timeframe: data.timeframe,
        direction: data.direction,
        headline: data.headline,
        entryPrice: data.entryPrice,
        entryZoneLow: data.entryZoneLow,
        entryZoneHigh: data.entryZoneHigh,
        stopLoss: data.stopLoss,
        tp1: data.tp1,
        tp2: data.tp2,
        tp3: data.tp3,
        riskRewardRatio: data.riskRewardRatio,
        htfBias: data.htfBias,
        ltfConfirmation: data.ltfConfirmation,
        confluenceScore: data.confluenceScore,
        confluenceFactors: data.confluenceFactors,
        marketConditions: data.marketConditions,
        structureExplanation: data.structureExplanation,
        liquidityExplanation: data.liquidityExplanation,
        zoneExplanation: data.zoneExplanation,
        newsRiskAssessment: data.newsRiskAssessment,
        invalidationConditions: data.invalidationConditions,
        sessionName: data.sessionName,
        strategyVersion: data.strategyVersion,
        dataSource: data.dataSource,
        outcome: data.direction === "BUY" || data.direction === "SELL" ? "OPEN" : "EXPIRED",
      })
      .returning();

    return NextResponse.json(
      { ok: true, duplicate: false, signal: inserted },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to record signal";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
