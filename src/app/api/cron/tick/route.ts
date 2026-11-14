import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { tick } from "@/jobs/handlers";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Runs one scheduler pass. Requires CRON_SECRET as a bearer token.
 * Vercel Cron calls this with GET and sends the header automatically when CRON_SECRET is set; other schedulers may POST.
 */
async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const a = Buffer.from(given), b = Buffer.from(secret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await tick());
}

export const GET = handle;
export const POST = handle;
