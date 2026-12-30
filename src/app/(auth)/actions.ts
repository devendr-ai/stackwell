"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { withParam, safeMessage } from "@/lib/action";
import { safeNext } from "@/lib/next-path";
import { clearSessionCookie, sessionToken, setSessionCookie } from "@/lib/session";
import { createSession, rateLimit, revokeSession, signIn, signUp } from "@/services/accounts";

async function clientKey() {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? "local").trim().slice(0, 60);
}

export async function loginAction(formData: FormData) {
  const next = safeNext(formData.get("next"));
  let dest = next ?? "/dashboard";
  try {
    await rateLimit(`login-ip:${await clientKey()}`, 30, 15 * 60);
    const { token, expiresAt } = await signIn({ email: String(formData.get("email") ?? ""), password: String(formData.get("password") ?? ""), userAgent: (await headers()).get("user-agent") });
    await setSessionCookie(token, expiresAt);
  } catch (e) {
    const msg = safeMessage(e);
    if (!msg) console.error("[auth] login failed unexpectedly", e);
    dest = withParam(next ? `/login?next=${encodeURIComponent(next)}` : "/login", "err", msg ?? "Could not sign in. Please try again.");
  }
  redirect(dest);
}

export async function signupAction(formData: FormData) {
  let dest = "/dashboard?ok=" + encodeURIComponent("Welcome to Stackwell. Add your first card to get started.");
  try {
    await rateLimit(`signup-ip:${await clientKey()}`, 10, 60 * 60);
    const user = await signUp({ email: String(formData.get("email") ?? ""), name: String(formData.get("name") ?? ""), password: String(formData.get("password") ?? "") });
    const { token, expiresAt } = await createSession(user.id, (await headers()).get("user-agent"));
    await setSessionCookie(token, expiresAt);
  } catch (e) {
    const msg = safeMessage(e);
    if (!msg) console.error("[auth] signup failed unexpectedly", e);
    dest = withParam("/signup", "err", msg ?? "Could not create the account. Please try again.");
  }
  redirect(dest);
}

export async function logoutAction() {
  const token = await sessionToken();
  if (token) await revokeSession(token);
  await clearSessionCookie();
  redirect("/login?ok=" + encodeURIComponent("You are signed out."));
}
