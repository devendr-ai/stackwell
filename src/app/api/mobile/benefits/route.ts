import type { NextRequest } from "next/server";
import { mobileRoute } from "@/lib/mobile-api";
import { benefitTracker } from "@/services/benefit-tracker";

export async function GET(req: NextRequest) {
  return mobileRoute(req, (userId) => benefitTracker(userId));
}
