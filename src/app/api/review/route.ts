
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  backtestRuns,
  signals,
  strategyVersions,
  terminalSettings,
} from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import {
  buildSelfImprovementReview,
  computeLivePerformance,
} from "@/brain/performance-review";
import {
  DEFAULT_STRATEGY_PARAMETERS,
  ensureBaselineStrategyVersion,
  getOrInitSettings,
} from "@/db/defaults";
import type { BacktestSegmentMetrics } from "@/shared/types/trading";

export const dynamic = "force-dynamic";

const createVersionSchema = z.object({
  version: z.string().min(3).max(30).regex(/^v\d+\.\d+\.\d+$/),
  name: z.string().min(3).max(80),
  description: z.string().min(5).max(300),
  changeRationale: z.string().min(10).max(400),
  minConfluenceThreshold: z.number().int().min(50).max(95),
  minRiskReward: z.number().min(1.2).max(5.0),
  deadZoneStrictMode: z.boolean(),
  activate: z.boolean().default(false),
});

export async function GET() {
  try {
    const db = await getDb();

    await ensureBaselineStrategyVersion();

    const [signalRows, btRows, versions] = await Promise.all([
      db.select().from(signals).orderBy(desc(signals.createdAt)).limit(300),
      db.select().from(backtestRuns).orderBy(desc(backtestRuns.createdAt)).limit(50),
      db.select().from(strategyVersions).orderBy(desc(strategyVersions.createdAt)),
    ]);

    const liveStats = computeLivePerformance(signalRows);

    const resolvedRows = signalRows.filter(
      (r) =>
        r.outcome === "WIN" ||
        r.outcome === "LOSS" ||
        r.outcome === "BREAKEVEN"
    );

    const oosMetrics = btRows
      .map((r) => r.outOfSampleMetrics as BacktestSegmentMetrics)
      .filter((m) => m && m.totalTrades > 0);

    const isMetrics = btRows
      .map((r) => r.inSampleMetrics as BacktestSegmentMetrics)
      .filter((m) => m && m.totalTrades > 0);

    const backtestSummary = {
      runCount: btRows.length,
      avgOosWinRate:
        oosMetrics.length > 0
          ? Number(
              (
                oosMetrics.reduce((s, m) => s + m.winRate, 0) /
                oosMetrics.length
              ).toFixed(1)
            )
          : null,
      avgOosExpectancyR:
        oosMetrics.length > 0
          ? Number(
              (
                oosMetrics.reduce((s, m) => s + m.expectancyR, 0) /
                oosMetrics.length
              ).toFixed(2)
            )
          : null,
      avgIsExpectancyR:
        isMetrics.length > 0
          ? Number(
              (
                isMetrics.reduce((s, m) => s + m.expectancyR, 0) /
                isMetrics.length
              ).toFixed(2)
            )
          : null,
    };

    const recommendations = buildSelfImprovementReview(
      liveStats,
      resolvedRows,
      backtestSummary
    );

    return NextResponse.json({
      ok: true,
      liveStats,
      backtestSummary,
      recommendations,
      strategyVersions: versions,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load review";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const parsed = createVersionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Invalid strategy version payload",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const db = await getDb();
    const d = parsed.data;

    const existing = await db
      .select()
      .from(strategyVersions)
      .where(eq(strategyVersions.version, d.version))
      .limit(1);

    if (existing.length > 0) {
      return NextResponse.json(
        { ok: false, error: `Strategy version ${d.version} already exists.` },
        { status: 409 }
      );
    }

    if (d.activate) {
      await db.update(strategyVersions).set({ isActive: false });
    }

    const [created] = await db
      .insert(strategyVersions)
      .values({
        version: d.version,
        name: d.name,
        description: d.description,
        changeRationale: d.changeRationale,
        isActive: d.activate,
        parametersJson: {
          ...DEFAULT_STRATEGY_PARAMETERS,
          minConfluenceThreshold: d.minConfluenceThreshold,
          minRiskReward: d.minRiskReward,
          deadZoneStrictMode: d.deadZoneStrictMode,
        },
      })
      .returning();

    if (d.activate) {
      await getOrInitSettings();

      const rows = await db.select().from(terminalSettings).limit(1);

      if (rows.length > 0) {
        await db
          .update(terminalSettings)
          .set({
            minConfluenceThreshold: d.minConfluenceThreshold,
            minRiskReward: d.minRiskReward,
            deadZoneStrictMode: d.deadZoneStrictMode,
            activeStrategyVersion: d.version,
            updatedAt: new Date(),
          })
          .where(eq(terminalSettings.id, rows[0].id));
      }
    }

    return NextResponse.json(
      { ok: true, strategyVersion: created },
      { status: 201 }
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to save strategy version";

    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
