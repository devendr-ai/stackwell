/**
 * Where to send someone after sign-in. Only same-site paths are accepted (never another host), so a crafted
 * link cannot turn the login page into an open redirect.
 */
export function safeNext(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 500) return null;
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return null;
  if (/[\r\n]/.test(v)) return null;
  return v;
}
