"use client";
import { useActionState, useState } from "react";
import { createTokenAction } from "@/app/(app)/extension-actions";

/** Creates an extension token and shows it once, with a copy button. */
export function CreateExtensionToken() {
  const [state, action, pending] = useActionState(createTokenAction, null);
  const [copied, setCopied] = useState(false);
  if (state?.token) {
    return (
      <div className="rounded-xl border border-good/30 bg-good-soft p-3 text-sm">
        <p className="font-semibold text-good">Token created. Copy it now: it will not be shown again.</p>
        <div className="mt-2 flex gap-2">
          <input readOnly value={state.token} aria-label="New extension token" className="input min-w-0 flex-1 font-mono text-[12px]" onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="btn btn-secondary btn-sm" onClick={async () => { await navigator.clipboard.writeText(state.token!); setCopied(true); }}>{copied ? "Copied" : "Copy"}</button>
        </div>
        <p className="mt-2 text-muted">Paste it into the extension&apos;s settings (click the Stackwell icon in Chrome&apos;s toolbar).</p>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label className="block"><span className="label">Name</span><input name="label" className="input w-56" defaultValue="Chrome on my Mac" maxLength={40} /></label>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Creating…" : "Create token"}</button>
      {state?.error && <p role="alert" className="w-full text-sm text-danger">{state.error}</p>}
    </form>
  );
}
