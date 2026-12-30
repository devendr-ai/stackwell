import { NextResponse } from "next/server";
import { authorizationUrl, googleConfig, newOAuthState, redirectUri } from "@/lib/google";
import { safeNext } from "@/lib/next-path";

export const dynamic = "force-dynamic";
const OAUTH_COOKIE = "sw_oauth";

export async function GET(req: Request) {
  const cfg = googleConfig();
  const origin = new URL(req.url).origin;
  if (!cfg) return NextResponse.redirect(new URL("/login?err=" + encodeURIComponent("Google sign-in is not set up on this site."), origin));
  const s = { ...newOAuthState(), next: safeNext(new URL(req.url).searchParams.get("next")) };
  const res = NextResponse.redirect(authorizationUrl(cfg.clientId, redirectUri(origin), s));
  // Short-lived, HttpOnly, and scoped to the auth routes. Lax is required so it survives the redirect back from Google.
  res.cookies.set(OAUTH_COOKIE, JSON.stringify(s), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/auth/google", maxAge: 600 });
  return res;
}
