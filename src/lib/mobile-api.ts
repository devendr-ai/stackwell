import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { UserError } from "@/lib/errors";
import { userForMobileToken } from "@/services/mobile-auth";

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
export const bearer = (req: NextRequest) => req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;

/** Runs `fn` for the signed-in iPhone-app user; 401 without a valid app token. */
export async function mobileRoute(req: NextRequest, fn: (userId: string) => Promise<unknown>) {
  const userId = await userForMobileToken(bearer(req));
  if (!userId) return json({ error: "Signed out. Sign in again in the app." }, 401);
  try {
    return json(await fn(userId));
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    console.error("mobile api failed", e);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
}
