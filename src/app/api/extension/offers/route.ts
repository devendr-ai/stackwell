import { NextResponse, type NextRequest } from "next/server";
import { UserError } from "@/lib/errors";
import { AuthError, rateLimit } from "@/services/accounts";
import { NeedsCardChoice, syncBrowserOffers, userForExtensionToken, type SyncPayload } from "@/services/browser-offers";

const MAX_BYTES = 512 * 1024;
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Receives offers the Stackwell browser extension read from an issuer's offers page.
 * Auth: Authorization: Bearer swx_… (an extension token from Settings). Never a session cookie.
 */
export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const userId = await userForExtensionToken(token);
  if (!userId) return json({ error: "Extension token is missing or revoked. Create a new one in Stackwell Settings." }, 401);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return json({ error: "Request too large." }, 413);
  try {
    await rateLimit(`ext-sync:${userId}`, 120, 3600);
    const raw = await req.text();
    if (raw.length > MAX_BYTES) return json({ error: "Request too large." }, 413);
    const result = await syncBrowserOffers(userId, JSON.parse(raw) as SyncPayload);
    return json({ ok: true, ...result });
  } catch (e) {
    if (e instanceof NeedsCardChoice) return json({ error: e.message, needsCard: true, candidates: e.candidates }, 409);
    if (e instanceof AuthError) return json({ error: e.message }, 429);
    if (e instanceof UserError || e instanceof SyntaxError) return json({ error: e instanceof SyntaxError ? "Invalid JSON." : e.message }, 400);
    console.error("extension sync failed", e);
    return json({ error: "Sync failed. Try again later." }, 500);
  }
}
