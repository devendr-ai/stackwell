"use server";
import { revalidatePath } from "next/cache";
import { safeMessage } from "@/lib/action";
import { requireUser } from "@/lib/session";
import { createExtensionToken, revokeExtensionToken } from "@/services/browser-offers";

/** Returns the new token to the page so it can be shown once. It is never put in a URL or a log. */
export async function createTokenAction(_prev: { token?: string; error?: string } | null, f: FormData): Promise<{ token?: string; error?: string }> {
  const user = await requireUser();
  try {
    const token = await createExtensionToken(user.id, String(f.get("label") ?? ""));
    revalidatePath("/settings");
    return { token };
  } catch (e) {
    return { error: safeMessage(e) ?? "Could not create a token. Try again." };
  }
}

export async function revokeTokenAction(f: FormData) {
  const user = await requireUser();
  await revokeExtensionToken(user.id, String(f.get("id") ?? ""));
  revalidatePath("/settings");
}
