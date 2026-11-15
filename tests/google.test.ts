import { describe, expect, it } from "vitest";
import { authorizationUrl, decodeIdToken, newOAuthState, validateClaims, type GoogleClaims } from "@/lib/google";

const now = 1_800_000_000;
const good: GoogleClaims = { iss: "https://accounts.google.com", aud: "client-1", sub: "123", email: "a@example.test", email_verified: true, name: "A", nonce: "n-1", exp: now + 300 };
const check = (c: Partial<GoogleClaims>) => () => validateClaims({ ...good, ...c }, { clientId: "client-1", nonce: "n-1", nowSeconds: now });

describe("Google ID token validation", () => {
  it("accepts a valid token", () => {
    expect(check({})()).toEqual({ sub: "123", email: "a@example.test", name: "A" });
  });
  it("rejects wrong issuer, audience, nonce, expiry, and unverified email", () => {
    expect(check({ iss: "https://evil.example" })).toThrow(/issuer/);
    expect(check({ aud: "someone-else" })).toThrow(/different application/);
    expect(check({ nonce: "n-2" })).toThrow(/browser session/);
    expect(check({ nonce: undefined })).toThrow(/browser session/);
    expect(check({ exp: now - 3600 })).toThrow(/expired/);
    expect(check({ email_verified: false })).toThrow(/not verified/);
    expect(check({ sub: undefined })).toThrow(/account id/);
  });
  it("builds an authorization request with state, nonce, and PKCE", () => {
    const s = newOAuthState();
    const u = new URL(authorizationUrl("client-1", "https://app.example/api/auth/google/callback", s));
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("state")).toBe(s.state);
    expect(u.searchParams.get("nonce")).toBe(s.nonce);
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("code_challenge")).not.toBe(s.verifier);
    expect(u.searchParams.get("scope")).toBe("openid email profile");
    expect(new Set([s.state, s.nonce, s.verifier]).size).toBe(3);
  });
  it("decodes a token payload and rejects malformed tokens", () => {
    const token = ["x", Buffer.from(JSON.stringify(good)).toString("base64url"), "y"].join(".");
    expect(decodeIdToken(token).sub).toBe("123");
    expect(() => decodeIdToken("not-a-token")).toThrow(/Malformed/);
  });
});
