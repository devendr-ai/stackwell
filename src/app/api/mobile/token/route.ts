import type { NextRequest } from "next/server";
import { UserError } from "@/lib/errors";
import { bearer, json } from "@/lib/mobile-api";
import { rateLimit, AuthError } from "@/services/accounts";
import { exchangeConnectCode, revokeMobileToken } from "@/services/mobile-auth";

/** The app exchanges its one-time code + PKCE verifier for an app token. */
export async function POST(req: NextRequest) {
  try {
    await rateLimit(`mobile-token:${(req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim()}`, 20, 900);
    const body = (await req.json()) as { code?: string; verifier?: string };
    return json(await exchangeConnectCode(String(body.code ?? ""), String(body.verifier ?? "")));
  } catch (e) {
    if (e instanceof AuthError) return json({ error: e.message }, 429);
    if (e instanceof UserError || e instanceof SyntaxError) return json({ error: e instanceof SyntaxError ? "Invalid request." : e.message }, 400);
    console.error("mobile token failed", e);
    return json({ error: "Sign-in failed. Try again." }, 500);
  }
}

/** Sign out of the app: revokes its token. */
export async function DELETE(req: NextRequest) {
  const t = bearer(req);
  if (t) await revokeMobileToken(t);
  return json({ ok: true });
}
