"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { openLink, savedLinkState } from "@/components/plaid-link";

export function PlaidOAuthResume() {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const state = savedLinkState();
    const run = state ? openLink(state, (msg, ok) => (ok ? router.push(`/accounts?ok=${encodeURIComponent(msg)}`) : setError(msg || "The connection was not completed.")), window.location.href)
      : Promise.reject(new Error("This bank login link has expired. Start the connection again."));
    run.catch((e: Error) => setError(e.message));
  }, [router]);
  return (
    <div className="card mx-auto max-w-md p-6 text-center">
      {error ? (<><h1 className="text-lg font-semibold">Connection not finished</h1><p role="alert" className="mt-2 text-sm text-muted">{error}</p><Link href="/connections" className="btn btn-secondary mt-4">Back to connections</Link></>)
        : (<><h1 className="text-lg font-semibold">Finishing your bank connection…</h1><p className="mt-2 text-sm text-muted">Returning from your bank. Plaid will open in a moment.</p></>)}
    </div>
  );
}
