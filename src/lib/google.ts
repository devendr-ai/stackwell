/**
 * Google sign-in (OpenID Connect, authorization code flow with PKCE).
 * No client library: the flow is three HTTPS calls and a handful of checks, kept here so they can be tested.
 */
import crypto from "node:crypto";

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export const googleConfig = () => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
};
export const googleEnabled = () => googleConfig() !== null;

export const redirectUri = (origin: string) => `${(process.env.APP_URL || origin).replace(/\/$/, "")}/api/auth/google/callback`;

export interface OAuthState { state: string; nonce: string; verifier: string; next?: string | null }

export function newOAuthState(): OAuthState {
  const rand = () => crypto.randomBytes(32).toString("base64url");
  return { state: rand(), nonce: rand(), verifier: rand() };
}

export function authorizationUrl(clientId: string, redirect: string, s: OAuthState): string {
  const q = new URLSearchParams({
    client_id: clientId, redirect_uri: redirect, response_type: "code", scope: "openid email profile",
    state: s.state, nonce: s.nonce, code_challenge: crypto.createHash("sha256").update(s.verifier).digest("base64url"), code_challenge_method: "S256", prompt: "select_account",
  });
  return `${GOOGLE_AUTH_URL}?${q}`;
}

export interface GoogleClaims { iss?: string; aud?: string; sub?: string; email?: string; email_verified?: boolean | string; name?: string; nonce?: string; exp?: number }

export function decodeIdToken(idToken: string): GoogleClaims {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Malformed ID token.");
  return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
}

/**
 * Validates ID token claims. The token is received directly from Google's token endpoint over TLS in exchange
 * for a one-time code, so per OpenID Connect Core §3.1.3.7 the TLS channel authenticates the issuer and the
 * signature need not be re-verified. Every other check is enforced here.
 */
export function validateClaims(c: GoogleClaims, expect: { clientId: string; nonce: string; nowSeconds: number }): { sub: string; email: string; name: string } {
  if (!c.iss || !ISSUERS.includes(c.iss)) throw new Error("Unexpected token issuer.");
  if (c.aud !== expect.clientId) throw new Error("Token was issued for a different application.");
  if (!c.exp || c.exp < expect.nowSeconds - 60) throw new Error("Token has expired.");
  if (!c.nonce || !safeEqual(c.nonce, expect.nonce)) throw new Error("Sign-in response does not match this browser session.");
  if (!c.sub || !c.email) throw new Error("Google did not share an account id and email.");
  if (c.email_verified !== true && c.email_verified !== "true") throw new Error("Your Google email address is not verified.");
  return { sub: c.sub, email: c.email, name: c.name ?? "" };
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export async function exchangeCode(code: string, verifier: string, redirect: string, cfg: { clientId: string; clientSecret: string }): Promise<string> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ code, client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: redirect, grant_type: "authorization_code", code_verifier: verifier }),
  });
  if (!res.ok) throw new Error(`Google token exchange failed (${res.status}).`);
  const body = (await res.json()) as { id_token?: string };
  if (!body.id_token) throw new Error("Google did not return an ID token.");
  return body.id_token;
}
