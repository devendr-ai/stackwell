import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { API_BASE } from "./config";
import { api, setToken } from "./api";

const b64url = (b64: string) => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomB64url = (bytes: number) => {
  const r = Crypto.getRandomBytes(bytes);
  let bin = "";
  r.forEach((x) => { bin += String.fromCharCode(x); });
  return b64url(globalThis.btoa(bin));
};

/**
 * Sign in through the Stackwell website in a secure browser sheet (works with Google sign-in too).
 * PKCE: the website hands back a one-time code that only this app, holding the verifier, can exchange.
 */
export async function signIn(): Promise<{ name: string } | null> {
  const verifier = randomB64url(48);
  const challenge = b64url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
  const state = randomB64url(16);
  // stackwell://auth in the real app; exp://…/--/auth when testing in Expo Go.
  const redirect = Linking.createURL("auth");
  const result = await WebBrowser.openAuthSessionAsync(`${API_BASE}/mobile/connect?challenge=${challenge}&state=${state}&redirect=${encodeURIComponent(redirect)}`, redirect);
  if (result.type !== "success") return null;
  const url = new URL(result.url);
  if (url.searchParams.get("state") !== state) throw new Error("Sign-in did not match. Please try again.");
  const code = url.searchParams.get("code");
  if (!code) throw new Error("Sign-in was cancelled.");
  const r = await api<{ token: string; name: string }>("/api/mobile/token", { method: "POST", body: JSON.stringify({ code, verifier }) });
  await setToken(r.token);
  return { name: r.name };
}

export async function signOut() {
  await api("/api/mobile/token", { method: "DELETE" }).catch(() => undefined);
  await setToken(null);
}
