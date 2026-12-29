"use server";
import { completePlaidLink, completePlaidUpdate, plaidLinkToken } from "@/integrations/service";
import { SCOPE_LABELS, type Scope } from "@/integrations/types";
import { safeMessage } from "@/lib/action";
import { requireUser } from "@/lib/session";
import { rateLimit } from "@/services/accounts";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const scopesOf = (v: string[]) => v.filter((x): x is Scope => x in SCOPE_LABELS);

async function run<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try { return { ok: true, value: await fn() }; } catch (e) {
    const msg = safeMessage(e) ?? (e instanceof Error && "code" in e ? e.message : null);
    if (!msg) console.error("[plaid] action failed", e);
    return { ok: false, error: msg ?? "Plaid did not respond as expected. Nothing was changed. Try again." };
  }
}

export async function plaidLinkTokenAction(scopes: string[], connectionId?: string): Promise<Result<string>> {
  const user = await requireUser();
  return run(async () => { await rateLimit(`plaid-link:${user.id}`, 20, 3600); return plaidLinkToken(user, scopesOf(scopes), connectionId); });
}

export async function plaidCompleteAction(publicToken: string, scopes: string[]): Promise<Result<string>> {
  const user = await requireUser();
  return run(async () => {
    const r = await completePlaidLink(user, publicToken, scopesOf(scopes));
    const cards = [r.accountsAdded && `${r.accountsAdded} card${r.accountsAdded === 1 ? "" : "s"} added`, r.accountsLinked && `${r.accountsLinked} matched to cards already in your wallet`].filter(Boolean).join(", ") || "no credit card accounts found";
    return `Connected ${r.institutionName}: ${cards}.${r.firstSync.ok ? "" : ` The first sync failed (${r.firstSync.error}) and will be retried.`}`;
  });
}

export async function plaidUpdateCompleteAction(connectionId: string): Promise<Result<string>> {
  const user = await requireUser();
  return run(async () => { const r = await completePlaidUpdate(user, connectionId); return r.ok ? "Reconnected and synced." : `Reconnected, but the sync failed: ${r.error}`; });
}
