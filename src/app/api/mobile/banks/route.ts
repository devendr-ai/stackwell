import type { NextRequest } from "next/server";
import { mobileRoute } from "@/lib/mobile-api";
import { SUPPORTED_BANKS } from "@/services/mobile";

export async function GET(req: NextRequest) {
  return mobileRoute(req, async () => ({ banks: SUPPORTED_BANKS }));
}
