import "./setup-db";
import crypto from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { signUp } from "@/services/accounts";
import { createExtensionToken, userForExtensionToken } from "@/services/browser-offers";
import { createConnectCode, exchangeConnectCode, revokeMobileToken, userForMobileToken } from "@/services/mobile-auth";
import { safeNext } from "@/lib/next-path";

let user: { id: string };
const pkce = () => { const verifier = crypto.randomBytes(48).toString("base64url"); return { verifier, challenge: crypto.createHash("sha256").update(verifier).digest("base64url") }; };

beforeAll(async () => { user = await signUp({ email: "app@mobile.test", name: "Dev Garg", password: "correct horse battery" }); });

describe("iPhone app sign-in", () => {
  it("exchanges a one-time code plus the PKCE verifier for an app token", async () => {
    const { verifier, challenge } = pkce();
    const code = await createConnectCode(user.id, challenge);
    const r = await exchangeConnectCode(code, verifier);
    expect(r.name).toBe("Dev Garg");
    expect(r.token.startsWith("swm_")).toBe(true);
    expect(await userForMobileToken(r.token)).toBe(user.id);
    expect(await userForExtensionToken(r.token)).toBe(user.id); // the app can also send offers
    await expect(exchangeConnectCode(code, verifier)).rejects.toThrow(/expired/); // single use
    await revokeMobileToken(r.token);
    expect(await userForMobileToken(r.token)).toBeNull();
  });

  it("rejects a wrong verifier and keeps extension tokens out of the app API", async () => {
    const { challenge } = pkce();
    const code = await createConnectCode(user.id, challenge);
    await expect(exchangeConnectCode(code, pkce().verifier)).rejects.toThrow(/Invalid/);
    const ext = await createExtensionToken(user.id, "Chrome");
    expect(await userForMobileToken(ext)).toBeNull();
    await expect(createConnectCode(user.id, "short")).rejects.toThrow();
  });

  it("only allows same-site return paths after login", () => {
    expect(safeNext("/mobile/connect?challenge=x")).toBe("/mobile/connect?challenge=x");
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", null]) expect(safeNext(bad)).toBeNull();
  });
});

describe("app redirect", () => {
  it("allows only the app's own link or Expo Go during development", async () => {
    const { appRedirect } = await import("@/services/mobile-auth");
    expect(appRedirect("stackwell://auth")).toBe("stackwell://auth");
    expect(appRedirect("exp://192.168.1.5:8081/--/auth")).toBe("exp://192.168.1.5:8081/--/auth");
    for (const bad of ["https://evil.com/auth", "exp://x/--/other", "javascript:alert(1)", undefined]) expect(appRedirect(bad)).toBe("stackwell://auth");
  });
});
