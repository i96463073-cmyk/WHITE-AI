
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { terminalSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getOrInitSettings } from "@/db/defaults";
import { getProvidersAudit } from "@/services/market-data";

export const dynamic = "force-dynamic";

const updateSettingsSchema = z.object({
  accountBalance: z.number().min(50).max(100_000_000),
  accountCurrency: z.enum(["USD", "EUR", "GBP", "KES"]),
  defaultRiskPercent: z.number().min(0.1).max(10),
  minConfluenceThreshold: z.number().int().min(45).max(95),
  minRiskReward: z.number().min(1.0).max(5.0),
  newsPreWindowMinutes: z.number().int().min(5).max(180),
  newsPostWindowMinutes: z.number().int().min(5).max(180),
  newsMediumImpactFilter: z.boolean(),
  deadZoneStrictMode: z.boolean(),
  preferredProvider: z.enum(["biquote", "twelvedata"]),
});

export async function GET() {
  try {
    const settings = await getOrInitSettings();

    return NextResponse.json({
      ok: true,
      settings,
      providersAudit: getProvidersAudit(),
      newsIntegrations: {
        biquoteCalendar: true,
        centralBankRss: true,
        marketauxConfigured: Boolean(process.env.MARKETAUX_API_KEY?.trim()),
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load settings";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = updateSettingsSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Invalid settings", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = await getDb();

    await getOrInitSettings();

    const rows = await db.select().from(terminalSettings).limit(1);
    const d = parsed.data;

    if (rows.length > 0) {
      await db
        .update(terminalSettings)
        .set({
          accountBalance: d.accountBalance,
          accountCurrency: d.accountCurrency,
          defaultRiskPercent: d.defaultRiskPercent,
          minConfluenceThreshold: d.minConfluenceThreshold,
          minRiskReward: d.minRiskReward,
          newsPreWindowMinutes: d.newsPreWindowMinutes,
          newsPostWindowMinutes: d.newsPostWindowMinutes,
          newsMediumImpactFilter: d.newsMediumImpactFilter,
          deadZoneStrictMode: d.deadZoneStrictMode,
          preferredProvider: d.preferredProvider,
          updatedAt: new Date(),
        })
        .where(eq(terminalSettings.id, rows[0].id));
    }

    const updated = await getOrInitSettings();

    return NextResponse.json({ ok: true, settings: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to save settings";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
