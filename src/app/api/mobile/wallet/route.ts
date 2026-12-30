import type { NextRequest } from "next/server";
import { mobileRoute } from "@/lib/mobile-api";
import { mobileWallet } from "@/services/mobile";

export async function GET(req: NextRequest) {
  return mobileRoute(req, (userId) => mobileWallet(userId));
}
