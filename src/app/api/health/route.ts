import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { jobCounts } from "@/jobs/queue";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await (await getDb()).execute(sql`select 1`);
    const jobs = await jobCounts();
    return NextResponse.json({ ok: true, db: "up", jobs: { queued: jobs.queued ?? 0, dead: jobs.dead ?? 0 } }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false, db: "down" }, { status: 503 });
  }
}
