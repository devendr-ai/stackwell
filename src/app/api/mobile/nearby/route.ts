import type { NextRequest } from "next/server";
import { mobileRoute } from "@/lib/mobile-api";
import { nearbyBest } from "@/services/quick";

export async function GET(req: NextRequest) {
  const u = new URL(req.url);
  return mobileRoute(req, (userId) => nearbyBest(userId, Number(u.searchParams.get("lat")), Number(u.searchParams.get("lon"))));
}
