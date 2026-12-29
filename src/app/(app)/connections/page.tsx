import { Link2 } from "lucide-react";
import Link from "next/link";
import { Submit } from "@/components/client";
import { Badge, Empty, Notice, PageHeader, Panel } from "@/components/ui";
import { PlaidLinkButton } from "@/components/plaid-link";
import { plaidAllowedFor } from "@/integrations/plaid";
import { listConnections, PROVIDERS, recentSyncRuns, type Health } from "@/integrations/service";
import { SCOPE_LABELS, type Scope } from "@/integrations/types";
import { ago, dateTime } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { getWallet } from "@/services/wallet";
import { reconnectAction, revokeAction, syncAction } from "../actions";

export const metadata = { title: "Connections" };
const HEALTH: Record<Health, { tone: "good" | "warn" | "danger" | "neutral"; label: string; help: string }> = {
  healthy: { tone: "good", label: "Syncing", help: "Last sync succeeded." },
  never_synced: { tone: "warn", label: "Not synced yet", help: "No successful sync so far." },
  stale: { tone: "warn", label: "Stale", help: "No successful sync in over 36 hours. Values shown are from the last good sync." },
  error: { tone: "danger", label: "Sync failing", help: "The last sync failed. Stored data is unchanged and retries are scheduled." },
  reauth_required: { tone: "danger", label: "Reconnect needed", help: "The institution needs you to authorize access again." },
  revoked: { tone: "neutral", label: "Revoked", help: "You revoked access. Nothing is synced and the access token was destroyed." },
};

export default async function ConnectionsPage() {
  const user = await requireUser();
  const [connections, runs, wallet] = await Promise.all([listConnections(user.id), recentSyncRuns(user.id, 12), getWallet(user.id)]);

  return (
    <>
      <PageHeader icon={<Link2 />} title="Connections" sub="Link accounts through a data provider to sync balances, transactions, and offers. You choose what each connection can access and can revoke it at any time." />
      <div className="mb-6"><Notice tone="info" title="How access works">Stackwell never asks for or stores bank usernames, passwords, or card numbers. Access is granted on the provider&apos;s own consent screen and stored only as an encrypted token that you can revoke here.</Notice></div>

      <h2 className="mb-2 font-semibold">Providers</h2>
      <ul className="mb-8 grid gap-3 md:grid-cols-2">
        {PROVIDERS.map((p) => (
          <li key={p.info.id} className="flex flex-col rounded-xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{p.info.name}</h3>{p.info.kind === "sandbox" ? <Badge tone="warn">Simulated data</Badge> : <Badge tone="info">Live provider</Badge>}{p.info.status === "available" ? <Badge tone="good">Available</Badge> : <Badge>{p.info.status === "awaiting_credentials" ? "Awaiting credentials" : "Awaiting approval"}</Badge>}</div>
            <p className="mt-1 text-sm text-muted">{p.info.description}</p>
            <p className="mt-1 text-[13px] text-muted">{p.info.statusNote}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">{p.info.capabilities.map((s) => <Badge key={s}>{SCOPE_LABELS[s].label}</Badge>)}</div>
            <div className="mt-3">{p.info.status !== "available" ? <span className="text-[13px] text-muted">Not available in this deployment.</span> : p.info.id === "plaid" && !plaidAllowedFor(user.email) ? <span className="text-[13px] text-muted">Limited to the site owner&apos;s account.</span> : <Link href={`/connections/new?provider=${p.info.id}`} className="btn btn-primary btn-sm">Connect</Link>}</div>
          </li>
        ))}
      </ul>

      <h2 className="mb-2 font-semibold">Your connections</h2>
      {connections.length === 0 ? <Empty art="connections" title="No connections yet">Everything in Stackwell works with manual entry. Connect the sandbox to see how syncing behaves, including failures and reconnects.</Empty> : (
        <ul className="space-y-3">
          {connections.map((c) => {
            const h = HEALTH[c.health];
            const cards = wallet.filter((w) => w.uc.connectionId === c.id);
            return (
              <li key={c.id} className="rounded-xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><h3 className="text-lg font-semibold">{c.institutionName}</h3><Badge tone={h.tone}>{h.label}</Badge>{c.provider?.kind === "sandbox" && <Badge tone="warn">Simulated</Badge>}</div>
                    <div className="text-[13px] text-muted">via {c.provider?.name ?? c.providerId} · authorized {dateTime(c.consentedAt)}{c.revokedAt ? ` · revoked ${dateTime(c.revokedAt)}` : ""}</div>
                    <p className="mt-1 text-sm">{h.help} {c.status !== "revoked" && <>Last successful sync: <strong>{ago(c.lastSuccessAt)}</strong>.</>}</p>
                    {c.lastError && c.status !== "revoked" && <p role="alert" className="mt-1 text-sm text-danger">Last error: {c.lastError}{c.failureCount > 1 ? ` (${c.failureCount} failures in a row)` : ""}</p>}
                    <div className="mt-2 text-[13px] text-muted">Access granted: {(c.scopes as Scope[]).map((s) => SCOPE_LABELS[s]?.label ?? s).join(", ")}</div>
                    <div className="mt-1 text-[13px] text-muted">Cards: {cards.length ? cards.map((w, i) => <span key={w.uc.id}>{i ? ", " : ""}<Link className="link" href={`/wallet/${w.uc.id}`}>{w.displayName}</Link></span>) : "none"}</div>
                  </div>
                  {c.status !== "revoked" && (
                    <div className="flex flex-wrap gap-2">
                      {c.status === "reauth_required" && c.providerId === "plaid" ? <PlaidLinkButton mode="update" connectionId={c.id} label="Reconnect" className="btn btn-primary btn-sm" /> : c.status === "reauth_required" ? <form action={reconnectAction}><input type="hidden" name="id" value={c.id} /><Submit className="btn btn-primary btn-sm" pendingText="Reconnecting…">Reconnect</Submit></form> : <form action={syncAction}><input type="hidden" name="id" value={c.id} /><Submit className="btn btn-secondary btn-sm" pendingText="Syncing…">Sync now</Submit></form>}
                    </div>
                  )}
                </div>
                {c.status !== "revoked" && (
                  <details className="mt-3 border-t border-line pt-3">
                    <summary className="cursor-pointer text-sm font-medium text-danger">Revoke access</summary>
                    <form action={revokeAction} className="mt-2 space-y-2 text-sm">
                      <input type="hidden" name="id" value={c.id} />
                      <p className="text-muted">Revoking tells the provider to end access, destroys the stored token, and stops all syncing. Your cards stay in the wallet as manual cards.</p>
                      <label className="flex items-center gap-2"><input type="checkbox" name="deleteData" /> Also delete transactions and offers that were synced from this connection</label>
                      <Submit className="btn btn-danger btn-sm" confirm="Revoke access for this connection?">Revoke access</Submit>
                    </form>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {runs.length > 0 && (
        <Panel title="Sync history" className="mt-8">
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>When</th><th>Institution</th><th>Trigger</th><th>Result</th><th>Details</th></tr></thead><tbody>
            {runs.map(({ run, institutionName }) => <tr key={run.id}><td className="whitespace-nowrap">{dateTime(run.startedAt)}</td><td>{institutionName}</td><td className="capitalize">{run.trigger}</td><td><Badge tone={run.status === "success" ? "good" : "danger"}>{run.status === "success" ? "Success" : "Failed"}</Badge></td><td className="text-[13px] text-muted">{run.status === "success" ? `${run.stats.snapshots ?? 0} card snapshot(s), ${run.stats.transactionsAdded ?? 0} new transaction(s), ${run.stats.offersAdded ?? 0} new offer(s)` : run.error}</td></tr>)}
          </tbody></table></div>
        </Panel>
      )}
    </>
  );
}
