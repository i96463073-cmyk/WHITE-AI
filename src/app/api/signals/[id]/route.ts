
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { signals } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

const updateOutcomeSchema = z.object({
  outcome: z.enum(["OPEN", "WIN", "LOSS", "BREAKEVEN", "INVALIDATED", "EXPIRED"]),
  outcomeR: z.number().min(-10).max(25).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const numericId = Number(id);

    if (!Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json(
        { ok: false, error: "Invalid signal ID" },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsed = updateOutcomeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Invalid outcome payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = await getDb();

    const existing = await db
      .select()
      .from(signals)
      .where(eq(signals.id, numericId))
      .limit(1);

    if (existing.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Signal not found" },
        { status: 404 }
      );
    }

    const row = existing[0];

    const defaultR =
      parsed.data.outcome === "WIN"
        ? row.riskRewardRatio ?? 1.8
        : parsed.data.outcome === "LOSS"
          ? -1.0
          : parsed.data.outcome === "BREAKEVEN"
            ? 0.0
            : null;

    const outcomeR =
      parsed.data.outcomeR !== undefined ? parsed.data.outcomeR : defaultR;

    const [updated] = await db
      .update(signals)
      .set({
        outcome: parsed.data.outcome,
        outcomeR,
        notes: parsed.data.notes !== undefined ? parsed.data.notes : row.notes,
        resolvedAt: parsed.data.outcome === "OPEN" ? null : new Date(),
      })
      .where(eq(signals.id, numericId))
      .returning();

    return NextResponse.json({ ok: true, signal: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update signal outcome";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
