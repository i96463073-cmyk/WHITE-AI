
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { signals } from "@/db/schema";
import { and, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

const updateOutcomeSchema = z.object({
  outcome: z.enum([
    "WIN",
    "LOSS",
    "BREAKEVEN",
    "INVALIDATED",
    "EXPIRED",
  ]),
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
        {
          ok: false,
          error: "Invalid outcome payload",
          details: parsed.error.flatten(),
        },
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

    if (row.outcome !== "OPEN") {
      return NextResponse.json(
        {
          ok: false,
          error: "This signal is already closed. Its final result cannot be changed.",
          currentOutcome: row.outcome,
        },
        { status: 409 }
      );
    }

    const requestedOutcome = parsed.data.outcome;

    let defaultR: number | null = null;

    if (requestedOutcome === "WIN") {
      const entry = row.entryPrice;
      const stop = row.stopLoss;
      const target = row.tp3;

      if (
        entry == null ||
        stop == null ||
        target == null ||
        !Number.isFinite(entry) ||
        !Number.isFinite(stop) ||
        !Number.isFinite(target)
      ) {
        return NextResponse.json(
          {
            ok: false,
            error: "Cannot calculate TP3 WIN: entry, stop loss or TP3 is missing.",
          },
          { status: 400 }
        );
      }

      const risk =
        row.direction === "BUY"
          ? entry - stop
          : stop - entry;

      const reward =
        row.direction === "BUY"
          ? target - entry
          : entry - target;

      if (risk <= 0 || reward <= 0) {
        return NextResponse.json(
          {
            ok: false,
            error: "Invalid entry, stop loss or TP3 price levels.",
          },
          { status: 400 }
        );
      }

      defaultR = reward / risk;
    } else if (requestedOutcome === "LOSS") {
      defaultR = -1;
    } else if (requestedOutcome === "BREAKEVEN") {
      defaultR = 0;
    }

    const outcomeR =
      parsed.data.outcomeR !== undefined
        ? parsed.data.outcomeR
        : defaultR;

    const [updated] = await db
      .update(signals)
      .set({
        outcome: requestedOutcome,
        outcomeR,
        notes:
          parsed.data.notes !== undefined
            ? parsed.data.notes
            : row.notes,
        resolvedAt: new Date(),
      })
      .where(
        and(
          eq(signals.id, numericId),
          eq(signals.outcome, "OPEN")
        )
      )
      .returning();

    if (!updated) {
      return NextResponse.json(
        {
          ok: false,
          error: "Signal was already closed by another update.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      ok: true,
      signal: updated,
    });
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Failed to update signal outcome";

    return NextResponse.json(
      { ok: false, error: msg },
      { status: 500 }
    );
  }
}
