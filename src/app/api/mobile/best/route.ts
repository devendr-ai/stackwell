import type { NextRequest } from "next/server";
import { mobileRoute } from "@/lib/mobile-api";
import { quickBest } from "@/services/quick";

/** ?q=whole foods, or ?kind=merchant|category&id=… after picking a suggestion. */
export async function GET(req: NextRequest) {
  const u = new URL(req.url);
  const kind = u.searchParams.get("kind");
  const id = u.searchParams.get("id");
  return mobileRoute(req, (userId) => quickBest(userId, u.searchParams.get("q") ?? "", (kind === "merchant" || kind === "category" || kind === "history") && id ? { kind, id } : undefined));
}
