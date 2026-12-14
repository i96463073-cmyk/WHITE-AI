
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { backtestRuns } from "@/db/schema";
import { desc } from "drizzle-orm";
import {
  SUPPORTED_SYMBOLS,
  type BacktestConfig,
  type Timeframe,
} from "@/shared/types/trading";
import { getVerifiedCandles } from "@/services/market-data";
import { runCausalBacktest } from "@/brain/backtesting";
import { getOrInitSettings } from "@/db/defaults";

export const dynamic = "force-dynamic";

const backtestRequestSchema = z.object({
  symbol: z.enum(SUPPORTED_SYMBOLS),
  timeframe: z.enum(["M5", "M15", "M30", "H1", "H4", "D1"]),
  initialBalance: z.number().min(100).max(10_000_000).default(10000),
  riskPercent: z.number().min(0.1).max(5).default(1.0),
  spreadPips: z.number().min(0).max(25).default(1.2),
  slippagePips: z.number().min(0).max(15).default(0.3),
  commissionPerLot: z.number().min(0).max(50).default(7),
  minConfluence: z.number().int().min(40).max(95).default(64),
  minRiskReward: z.number().min(1.0).max(5.0).default(1.8),
  inSampleRatio: z.number().min(0.5).max(0.85).default(0.7),
});

function getHigherTfFor(tf: Timeframe): Timeframe {
  if (tf === "M5" || tf === "M15") return "H1";
  if (tf === "M30" || tf === "H1") return "H4";
  return "D1";
}

export async function GET() {
  try {
    const db = await getDb();

    const runs = await db
      .select()
      .from(backtestRuns)
      .orderBy(desc(backtestRuns.createdAt))
      .limit(25);

    return NextResponse.json({ ok: true, runs });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load backtest runs";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const db = await getDb();

    const body = await request.json();
    const parsed = backtestRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Invalid backtest parameters",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const settings = await getOrInitSettings();
    const htf = getHigherTfFor(parsed.data.timeframe);

    const [primaryFeed, htfFeed] = await Promise.all([
      getVerifiedCandles(
        parsed.data.symbol,
        parsed.data.timeframe,
        settings.preferredProvider,
        500
      ),
      getVerifiedCandles(
        parsed.data.symbol,
        htf,
        settings.preferredProvider,
        500
      ),
    ]);

    if (primaryFeed.candles.length < 40) {
      return NextResponse.json(
        {
          ok: false,
          error: `Insufficient verified historical candles (${primaryFeed.candles.length}) returned by ${primaryFeed.dataSource}. Backtesting requires at least 40 closed bars.`,
        },
        { status: 422 }
      );
    }

    const config: BacktestConfig = {
      ...parsed.data,
      strategyVersion: settings.activeStrategyVersion,
    };

    const result = runCausalBacktest(
      primaryFeed.candles,
      htfFeed.candles,
      config,
      primaryFeed.dataSource
    );

    const [saved] = await db
      .insert(backtestRuns)
      .values({
        instrument: config.symbol,
        timeframe: config.timeframe,
        strategyVersion: config.strategyVersion,
        dataSource: result.dataSource,
        candleCount: result.candleCount,
        dateRangeStart: result.dateRangeStart,
        dateRangeEnd: result.dateRangeEnd,
        inSampleBars: result.inSampleBars,
        outOfSampleBars: result.outOfSampleBars,
        initialBalance: config.initialBalance,
        finalBalance: result.finalBalance,
        totalTrades: result.overall.totalTrades,
        wins: result.overall.wins,
        losses: result.overall.losses,
        breakevens: result.overall.breakevens,
        winRate: result.overall.winRate,
        avgRR: result.overall.avgRR,
        maxDrawdownPercent: result.overall.maxDrawdownPercent,
        profitFactor: result.overall.profitFactor,
        expectancyR: result.overall.expectancyR,
        configJson: config,
        inSampleMetrics: result.inSample,
        outOfSampleMetrics: result.outOfSample,
        equityCurve: result.equityCurve,
        tradesJson: result.trades,
        methodologyNotes: result.methodologyNotes,
      })
      .returning();

    return NextResponse.json(
      { ok: true, result: { ...result, id: saved.id } },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Backtest execution failed";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
