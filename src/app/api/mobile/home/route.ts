import type { NextRequest } from "next/server";
import { mobileRoute } from "@/lib/mobile-api";
import { mobileHome } from "@/services/mobile";

export async function GET(req: NextRequest) {
  return mobileRoute(req, (userId) => mobileHome(userId));
}
