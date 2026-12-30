import type { NextRequest } from "next/server";
import { mobileRoute } from "@/lib/mobile-api";
import { UserError } from "@/lib/errors";
import { hideDoNext } from "@/services/do-next";

/** Hide one Do next item: body { key }. */
export async function POST(req: NextRequest) {
  return mobileRoute(req, async (userId) => {
    const body = (await req.json().catch(() => ({}))) as { key?: unknown };
    if (typeof body.key !== "string" || !body.key) throw new UserError("Missing item.");
    await hideDoNext(userId, body.key);
    return { ok: true };
  });
}
