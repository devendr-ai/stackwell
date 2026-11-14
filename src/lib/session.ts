import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { userForToken } from "@/services/accounts";

export const SESSION_COOKIE = "sw_session";

export async function setSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export const sessionToken = async () => (await cookies()).get(SESSION_COOKIE)?.value ?? null;

/** Current user for this request, or null. Deduplicated per request. */
export const currentUser = cache(async () => userForToken(await sessionToken()));

export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/dashboard?err=" + encodeURIComponent("That area is limited to catalog editors."));
  return user;
}
