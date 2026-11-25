import { NextResponse } from "next/server";
import { evaluateMarketSessions } from "@/services/sessions/session-engine";
import { getOrInitSettings } from "@/db/defaults";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = await getOrInitSettings();
    const snapshot = evaluateMarketSessions(new Date(), {
      strictDeadZone: settings.deadZoneStrictMode,
    });
    return NextResponse.json({ ok: true, sessions: snapshot });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to compute sessions";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
