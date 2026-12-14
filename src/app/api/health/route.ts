
import { getDb } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();

    await db.run(sql`SELECT 1`);

    return Response.json({
      ok: true,
      database: "Cloudflare D1",
      status: "connected",
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        database: "Cloudflare D1",
        status: "error",
        message:
          error instanceof Error
            ? error.message
            : "Database connection failed",
      },
      { status: 500 }
    );
  }
}
