import { NextRequest, NextResponse } from "next/server";
import {
  isSupportedSymbol,
  type SupportedSymbol,
} from "@/shared/types/trading";
import {
  evaluateNewsRisk,
  fetchEconomicCalendar,
  fetchFinancialNewsAndCentralBanks,
} from "@/services/news/news-engine";
import { getOrInitSettings } from "@/db/defaults";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawSym = (searchParams.get("symbol") || "XAUUSD").toUpperCase().trim();
    const symbol: SupportedSymbol = isSupportedSymbol(rawSym) ? rawSym : "XAUUSD";
    const settings = await getOrInitSettings();

    const [calendar, newsFeed] = await Promise.all([
      fetchEconomicCalendar(["US", "EU", "GB", "JP", "CH", "CA", "AU", "NZ"]),
      fetchFinancialNewsAndCentralBanks(symbol),
    ]);

    const risk = evaluateNewsRisk(symbol, calendar.events, calendar.sourceAvailable, {
      preWindowMinutes: settings.newsPreWindowMinutes,
      postWindowMinutes: settings.newsPostWindowMinutes,
      includeMediumImpact: settings.newsMediumImpactFilter,
    });

    return NextResponse.json({
      ok: true,
      symbol,
      fetchedAt: new Date().toISOString(),
      calendarAvailable: calendar.sourceAvailable,
      calendarError: calendar.error,
      events: calendar.events,
      articles: newsFeed.articles,
      sources: newsFeed.sources,
      risk,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load financial news";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
