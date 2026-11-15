import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { ensureCatalog } from "@/catalog/service";
import { schema } from "@/db";
import { jobCounts } from "@/jobs/queue";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await (await getDb()).execute(sql`select 1`);
    const jobs = await jobCounts();
    await ensureCatalog();
    const cards = await (await getDb()).select({ v: schema.catalogCards.verification }).from(schema.catalogCards);
    const catalog = { cards: cards.length, verified: cards.filter((c) => c.v === "verified").length };
    return NextResponse.json({ ok: true, db: "up", jobs: { queued: jobs.queued ?? 0, dead: jobs.dead ?? 0 }, catalog }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false, db: "down" }, { status: 503 });
  }
}
