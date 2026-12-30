import type { NextRequest } from "next/server";
import { mobileRoute } from "@/lib/mobile-api";
import { cardDetails } from "@/services/card-detail";

export async function GET(req: NextRequest) {
  return mobileRoute(req, (userId) => cardDetails(userId));
}
