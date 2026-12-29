"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { plaidCompleteAction, plaidLinkTokenAction, plaidUpdateCompleteAction } from "@/app/(app)/plaid-actions";

type PlaidHandler = { open: () => void };
type PlaidGlobal = { create: (o: { token: string; receivedRedirectUri?: string; onSuccess: (publicToken: string) => void; onExit: (err: { display_message?: string | null; error_message?: string } | null) => void }) => PlaidHandler };
declare global { interface Window { Plaid?: PlaidGlobal } }

const SCRIPT = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";
const STATE_KEY = "sw_plaid_link";
export interface LinkState { token: string; mode: "new" | "update"; scopes: string[]; connectionId?: string }

function loadPlaid(): Promise<PlaidGlobal> {
  if (window.Plaid) return Promise.resolve(window.Plaid);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.onload = () => (window.Plaid ? resolve(window.Plaid) : reject(new Error("Plaid did not load.")));
    s.onerror = () => reject(new Error("Could not load Plaid. Check your connection or ad blocker."));
    document.head.appendChild(s);
  });
}

/** Opens Plaid Link with a link token and finishes the connection on the server. Shared by the button and the bank-redirect page. */
export async function openLink(state: LinkState, done: (msg: string, ok: boolean) => void, receivedRedirectUri?: string) {
  const Plaid = await loadPlaid();
  // Kept for the round trip when a bank sends the user to its own site to log in and back (OAuth).
  sessionStorage.setItem(STATE_KEY, JSON.stringify(state));
  Plaid.create({
    token: state.token,
    receivedRedirectUri,
    onSuccess: async (publicToken) => {
      sessionStorage.removeItem(STATE_KEY);
      const r = state.mode === "update" ? await plaidUpdateCompleteAction(state.connectionId!) : await plaidCompleteAction(publicToken, state.scopes);
      done(r.ok ? r.value : r.error, r.ok);
    },
    onExit: (err) => {
      sessionStorage.removeItem(STATE_KEY);
      done(err ? err.display_message || err.error_message || "Plaid closed with an error." : "", false);
    },
  }).open();
}

export const savedLinkState = (): LinkState | null => { try { return JSON.parse(sessionStorage.getItem(STATE_KEY) ?? "null"); } catch { return null; } };

export function PlaidLinkButton({ mode, connectionId, formId, label, className = "btn btn-primary" }: { mode: "new" | "update"; connectionId?: string; formId?: string; label: string; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setError(null);
    let scopes: string[] = [];
    if (formId) {
      const form = document.getElementById(formId) as HTMLFormElement | null;
      if (form && !form.reportValidity()) return;
      scopes = form ? new FormData(form).getAll("scopes").map(String) : [];
    }
    setBusy(true);
    const t = await plaidLinkTokenAction(scopes, connectionId);
    if (!t.ok) { setBusy(false); setError(t.error); return; }
    try {
      await openLink({ token: t.value, mode, scopes, connectionId }, (msg, ok) => {
        setBusy(false);
        if (ok) router.push(`/accounts?ok=${encodeURIComponent(msg)}`);
        else if (msg) setError(msg);
      });
    } catch (e) { setBusy(false); setError((e as Error).message); }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={start} disabled={busy} aria-busy={busy} className={className}>{busy ? "Opening Plaid…" : label}</button>
      {error && <span role="alert" className="text-[13px] text-danger">{error}</span>}
    </span>
  );
}
