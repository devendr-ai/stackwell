import "server-only";
import crypto from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { audit } from "@/lib/audit";
import { randomToken, sha256 } from "@/lib/crypto";
import { UserError } from "@/lib/errors";

const CODE_TTL_MS = 5 * 60_000;
export const APP_REDIRECT = "stackwell://auth";
/** Where the code may be sent: the app itself, or Expo Go during development. The code is useless without the app's PKCE verifier. */
export const appRedirect = (v: unknown): string => (typeof v === "string" && (v === APP_REDIRECT || /^exp:\/\/[A-Za-z0-9.:-]+\/--\/auth$/.test(v)) ? v : APP_REDIRECT);

/** Step 1 (signed-in browser): a one-time code bound to the app's PKCE challenge. */
export async function createConnectCode(userId: string, challenge: string): Promise<string> {
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) throw new UserError("Invalid request from the app. Please try again.");
  const code = randomToken(24);
  const db = await getDb();
  await db.insert(s.mobileAuthCodes).values({ codeHash: sha256(code), userId, challenge, expiresAt: new Date(Date.now() + CODE_TTL_MS) });
  return code;
}

/** Step 2 (the app): exchange the code and the PKCE verifier for an app token. The token is returned once. */
export async function exchangeConnectCode(code: string, verifier: string, label = "iPhone app"): Promise<{ token: string; name: string }> {
  if (typeof code !== "string" || typeof verifier !== "string" || verifier.length < 43 || verifier.length > 128) throw new UserError("Invalid sign-in. Please try again.");
  const db = await getDb();
  const [row] = await db.update(s.mobileAuthCodes).set({ usedAt: new Date() })
    .where(and(eq(s.mobileAuthCodes.codeHash, sha256(code)), isNull(s.mobileAuthCodes.usedAt), gt(s.mobileAuthCodes.expiresAt, new Date()))).returning();
  if (!row) throw new UserError("That sign-in expired. Please try again.");
  const expected = crypto.createHash("sha256").update(verifier).digest("base64url");
  if (expected.length !== row.challenge.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(row.challenge))) throw new UserError("Invalid sign-in. Please try again.");
  const token = `swm_${randomToken(32)}`;
  await db.insert(s.extensionTokens).values({ tokenHash: sha256(token), userId: row.userId, label: label.slice(0, 40), kind: "mobile" });
  const [u] = await db.select({ name: s.users.name }).from(s.users).where(eq(s.users.id, row.userId));
  await audit({ userId: row.userId, actor: "user", action: "mobile_app.connected" });
  return { token, name: u?.name ?? "" };
}

/** The user behind an iPhone-app token, or null. Updates last-used time. */
export async function userForMobileToken(token: string | null | undefined): Promise<string | null> {
  if (!token || !token.startsWith("swm_") || token.length > 120) return null;
  const db = await getDb();
  const [row] = await db.update(s.extensionTokens).set({ lastUsedAt: new Date() }).where(and(eq(s.extensionTokens.tokenHash, sha256(token)), eq(s.extensionTokens.kind, "mobile"))).returning({ userId: s.extensionTokens.userId });
  return row?.userId ?? null;
}

export async function revokeMobileToken(token: string): Promise<void> {
  const db = await getDb();
  await db.delete(s.extensionTokens).where(and(eq(s.extensionTokens.tokenHash, sha256(token)), eq(s.extensionTokens.kind, "mobile")));
}
