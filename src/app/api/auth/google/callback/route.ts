import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { safeNext } from "@/lib/next-path";
import { decodeIdToken, exchangeCode, googleConfig, redirectUri, safeEqual, validateClaims, type OAuthState } from "@/lib/google";
import { SESSION_COOKIE } from "@/lib/session";
import { AuthError, rateLimit, signInWithGoogle } from "@/services/accounts";

export const dynamic = "force-dynamic";
const OAUTH_COOKIE = "sw_oauth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const fail = (msg: string) => {
    const res = NextResponse.redirect(new URL("/login?err=" + encodeURIComponent(msg), url.origin));
    res.cookies.delete({ name: OAUTH_COOKIE, path: "/api/auth/google" });
    return res;
  };
  const cfg = googleConfig();
  if (!cfg) return fail("Google sign-in is not set up on this site.");
  if (url.searchParams.get("error")) return fail("Google sign-in was cancelled.");

  let saved: OAuthState | null = null;
  try { saved = JSON.parse((await cookies()).get(OAUTH_COOKIE)?.value ?? "null"); } catch { saved = null; }
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!saved?.state || !code || !state || !safeEqual(state, saved.state)) return fail("That sign-in link expired. Please try again.");

  try {
    const h = await headers();
    await rateLimit(`google-ip:${(h.get("x-forwarded-for")?.split(",")[0] ?? "local").trim().slice(0, 60)}`, 30, 15 * 60);
    const idToken = await exchangeCode(code, saved.verifier, redirectUri(url.origin), cfg);
    const identity = validateClaims(decodeIdToken(idToken), { clientId: cfg.clientId, nonce: saved.nonce, nowSeconds: Math.floor(Date.now() / 1000) });
    const r = await signInWithGoogle(identity, h.get("user-agent"));
    const msg = r.created ? "Welcome to Stackwell. Add your first card to get started." : r.linked ? "Google is now linked to your account. Your old password was removed for safety; you can set a new one in Settings." : "";
    const next = safeNext(saved.next);
    const res = NextResponse.redirect(new URL(next ?? "/dashboard" + (msg ? "?ok=" + encodeURIComponent(msg) : ""), url.origin));
    res.cookies.set(SESSION_COOKIE, r.token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: r.expiresAt });
    res.cookies.delete({ name: OAUTH_COOKIE, path: "/api/auth/google" });
    return res;
  } catch (e) {
    if (e instanceof AuthError) return fail(e.message);
    console.error("[auth] google sign-in failed:", (e as Error).message);
    return fail("Google sign-in did not complete. Please try again.");
  }
}
