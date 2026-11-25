import { NextRequest, NextResponse } from "next/server";
import {
  isSupportedSymbol,
  isSupportedTimeframe,
  SUPPORTED_SYMBOLS,
  ALL_TIMEFRAMES,
} from "@/shared/types/trading";
import { runFullMarketAnalysis } from "@/brain/analyze";
import { getOrInitSettings } from "@/db/defaults";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawSymbol = (searchParams.get("symbol") || "XAUUSD").toUpperCase().trim();
    const rawTf = (searchParams.get("timeframe") || "M15").toUpperCase().trim();

    if (!isSupportedSymbol(rawSymbol)) {
      return NextResponse.json(
        {
          ok: false,
          error: `Unsupported symbol "${rawSymbol}". WHITE AI exclusively supports Forex pairs and Gold (XAUUSD): ${SUPPORTED_SYMBOLS.join(", ")}.`,
        },
        { status: 400 }
      );
    }

    if (!isSupportedTimeframe(rawTf)) {
      return NextResponse.json(
        {
          ok: false,
          error: `Unsupported timeframe "${rawTf}". Supported timeframes: ${ALL_TIMEFRAMES.join(", ")}.`,
        },
        { status: 400 }
      );
    }

    const settings = await getOrInitSettings();
    const analysis = await runFullMarketAnalysis(rawSymbol, rawTf, settings);

    return NextResponse.json({ ok: true, analysis });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to run market analysis";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
