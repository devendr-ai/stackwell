import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { API_BASE } from "./config";

const KEY = "stackwell.token";
let cached: string | null | undefined;
let onSignedOut: (() => void) | null = null;

// Development web preview only: the token comes from ?devtoken= and lives in memory (no Keychain on the web).
const devWebToken = () => (__DEV__ && Platform.OS === "web" ? new URLSearchParams(globalThis.location?.search ?? "").get("devtoken") : null);

export async function getToken(): Promise<string | null> {
  if (cached === undefined) cached = Platform.OS === "web" ? devWebToken() : await SecureStore.getItemAsync(KEY);
  return cached;
}
export async function setToken(token: string | null) {
  cached = token;
  if (Platform.OS === "web") return;
  if (token) await SecureStore.setItemAsync(KEY, token, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  else await SecureStore.deleteItemAsync(KEY);
}
export const setSignedOutHandler = (fn: () => void) => { onSignedOut = fn; };

export class ApiError extends Error {
  constructor(message: string, public status: number, public body: Record<string, unknown> = {}) { super(message); }
}

/** Calls the Stackwell API with the app token. A 401 signs the app out. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getToken();
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) } });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 401 && path.startsWith("/api/mobile")) { await setToken(null); onSignedOut?.(); }
  if (!res.ok) throw new ApiError(String(body.error ?? `Request failed (${res.status})`), res.status, body);
  return body as T;
}
