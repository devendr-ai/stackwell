import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { SensitiveDataError } from "@/domain/guards";
import { AuthError } from "@/services/accounts";
import { UserError } from "./errors";
import { requireUser } from "./session";

type User = Awaited<ReturnType<typeof requireUser>>;

/** Only same-site relative paths are accepted as a return target. */
export function safeBack(v: FormDataEntryValue | string | null | undefined, fallback: string): string {
  const s = String(v ?? "");
  return s.startsWith("/") && !s.startsWith("//") && !s.includes("\\") ? s : fallback;
}

export function withParam(path: string, key: "ok" | "err", message: string): string {
  const [base, hash] = path.split("#");
  const [p, q] = base.split("?");
  const sp = new URLSearchParams(q ?? "");
  sp.delete("ok");
  sp.delete("err");
  sp.set(key, message);
  return `${p}?${sp}${hash ? `#${hash}` : ""}`;
}

export const safeMessage = (e: unknown): string | null => (e instanceof UserError || e instanceof AuthError || e instanceof SensitiveDataError ? e.message : null);

/**
 * Wrapper for authenticated form actions: runs `fn` as the signed-in user, then redirects back
 * with a success or error message. Unexpected errors are logged and never shown verbatim.
 */
export async function act(formData: FormData, fallback: string, fn: (user: User) => Promise<string | { to: string; msg: string } | void>): Promise<never> {
  const user = await requireUser();
  const back = safeBack(formData.get("_back"), fallback);
  let dest: string;
  try {
    const r = await fn(user);
    dest = typeof r === "object" && r ? withParam(r.to, "ok", r.msg) : withParam(back, "ok", r || "Saved.");
  } catch (e) {
    const msg = safeMessage(e);
    if (!msg) console.error("[action] unexpected error", e);
    dest = withParam(back, "err", msg ?? "Something went wrong on our side. Nothing was changed. Please try again.");
  }
  revalidatePath("/", "layout");
  redirect(dest);
}
