import { NextResponse } from "next/server";
import {
  INSTRUMENT_SPECS,
  SUPPORTED_SYMBOLS,
} from "@/shared/types/trading";
import { getMarketQuotes, getProvidersAudit } from "@/services/market-data";
import { evaluateMarketSessions } from "@/services/sessions/session-engine";
import { getOrInitSettings } from "@/db/defaults";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = await getOrInitSettings();
    const { quotes, providerId, error } = await getMarketQuotes(
      [...SUPPORTED_SYMBOLS],
      settings.preferredProvider
    );

    const anyOpen = Object.values(quotes).some((q) => q.marketState === "open");
    const allClosed =
      Object.values(quotes).length > 0 &&
      Object.values(quotes).every((q) => q.marketState === "closed");

    const sessions = evaluateMarketSessions(new Date(), {
      strictDeadZone: settings.deadZoneStrictMode,
      marketState: anyOpen ? "open" : allClosed ? "closed" : "unknown",
    });

    const instruments = SUPPORTED_SYMBOLS.map((sym) => ({
      spec: INSTRUMENT_SPECS[sym],
      quote: quotes[sym] || null,
    }));

    return NextResponse.json({
      ok: true,
      providerId,
      error,
      fetchedAt: new Date().toISOString(),
      instruments,
      sessions,
      providersAudit: getProvidersAudit(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load market overview";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
