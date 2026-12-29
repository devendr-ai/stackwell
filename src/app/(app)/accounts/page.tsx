import Link from "next/link";
import { Plus, RefreshCw, Settings2 } from "lucide-react";
import { BankAvatar } from "@/components/bank";
import { PlaidLinkButton } from "@/components/plaid-link";
import { CardArt } from "@/components/card-art";
import { Submit } from "@/components/client";
import { Badge, Empty, Notice, PageHeader } from "@/components/ui";
import { listConnections, type Health } from "@/integrations/service";
import { ago } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { getWallet, type WalletItem } from "@/services/wallet";
import { reconnectAction, syncAction } from "../actions";

export const metadata = { title: "Accounts" };
const DOT: Record<Health, string> = { healthy: "bg-good", never_synced: "bg-warn", stale: "bg-warn", error: "bg-danger", reauth_required: "bg-danger", revoked: "bg-muted" };

export default async function AccountsPage() {
  const user = await requireUser();
  const [wallet, connections] = await Promise.all([getWallet(user.id), listConnections(user.id)]);
  const live = connections.filter((c) => c.status !== "revoked");

  // One tile per synced connection, then one per bank for manually added cards.
  const synced = live.map((c) => ({ conn: c, cards: wallet.filter((w) => w.uc.connectionId === c.id) }));
  const syncedIds = new Set(synced.flatMap((s) => s.cards.map((w) => w.uc.id)));
  const manual = new Map<string, WalletItem[]>();
  for (const w of wallet) if (!syncedIds.has(w.uc.id)) manual.set(w.card.issuerName, [...(manual.get(w.card.issuerName) ?? []), w]);
  const lastSync = live.map((c) => c.lastSuccessAt).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0];
  const total = synced.length + manual.size;

  const Thumbs = ({ cards }: { cards: WalletItem[] }) => (
    <div className="flex items-center gap-3">
      <span className="text-sm text-muted">{cards.length} card{cards.length === 1 ? "" : "s"}</span>
      <div className="flex -space-x-5">{cards.slice(0, 4).map((w) => <Link key={w.uc.id} href={`/wallet/${w.uc.id}`} title={w.displayName} className="transition-transform hover:z-10 hover:-translate-y-0.5"><CardArt id={w.uc.catalogCardId} name={w.card.name} issuer={w.card.issuerName} size="sm" className="ring-2 ring-surface" /></Link>)}</div>
    </div>
  );

  return (
    <>
      <PageHeader title="Accounts" sub={total ? `${total} account${total === 1 ? "" : "s"} · ${lastSync ? `last sync ${ago(lastSync)}` : "no syncs yet"}` : "Add a bank to bring its cards into your wallet."} actions={<Link href="/accounts/add" className="btn btn-primary"><Plus className="h-4 w-4" /> Add account</Link>} />
      <div className="mb-6"><Notice tone="info" title="How accounts are added today">Pick your bank and choose the cards you hold. Automatic syncing from real banks needs an approved data provider, which is not connected yet, so balances are entered by hand. You can try automatic sync with the built-in sandbox bank; its data is simulated and labeled. Stackwell never asks for bank passwords.</Notice></div>

      {total === 0 ? <Empty title="No accounts yet" action={<Link href="/accounts/add" className="btn btn-primary"><Plus className="h-4 w-4" /> Add account</Link>}>Choose a bank, tick the cards you have, and you are set up in under a minute.</Empty> : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {synced.map(({ conn, cards }) => (
            <li key={conn.id} className="card flex flex-col p-5">
              <div className="flex items-start gap-3">
                <BankAvatar name={conn.institutionName} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-lg font-semibold">{conn.institutionName}</div>
                  <div className="flex items-center gap-1.5 text-sm text-muted"><span className={`h-2 w-2 rounded-full ${DOT[conn.health]}`} />{conn.health === "healthy" || conn.health === "stale" ? `Synced ${ago(conn.lastSuccessAt)}` : conn.health === "reauth_required" ? "Reconnect needed" : conn.health === "error" ? "Sync failing" : "Not synced yet"}</div>
                </div>
                <Link href="/connections" aria-label={`Manage ${conn.institutionName}`} title="Manage connection" className="grid h-9 w-9 place-items-center rounded-xl bg-surface-2 text-muted hover:text-ink"><Settings2 className="h-4 w-4" /></Link>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">{conn.provider?.kind === "sandbox" && <Badge tone="warn">Simulated</Badge>}{conn.lastError && <Badge tone="danger">{conn.lastError.slice(0, 48)}</Badge>}</div>
              <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
                {conn.status === "reauth_required" && conn.providerId === "plaid"
                  ? <PlaidLinkButton mode="update" connectionId={conn.id} label="Reconnect" className="btn btn-primary btn-sm" />
                  : conn.status === "reauth_required"
                  ? <form action={reconnectAction}><input type="hidden" name="id" value={conn.id} /><input type="hidden" name="_back" value="/accounts" /><Submit className="btn btn-primary btn-sm" pendingText="Reconnecting…">Reconnect</Submit></form>
                  : <form action={syncAction}><input type="hidden" name="id" value={conn.id} /><input type="hidden" name="_back" value="/accounts" /><Submit className="btn btn-primary btn-sm" pendingText="Syncing…"><RefreshCw className="h-3.5 w-3.5" /> Sync</Submit></form>}
                <Thumbs cards={cards} />
              </div>
            </li>
          ))}
          {[...manual.entries()].map(([bank, cards]) => (
            <li key={bank} className="card flex flex-col p-5">
              <div className="flex items-start gap-3">
                <BankAvatar name={bank} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-lg font-semibold">{bank}</div>
                  <div className="flex items-center gap-1.5 text-sm text-muted"><span className="h-2 w-2 rounded-full bg-muted" />Manual · you update balances</div>
                </div>
              </div>
              <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-4" style={{ marginTop: "1.25rem" }}>
                <Link href={`/accounts/add?bank=${encodeURIComponent(cards[0].card.issuerId)}`} className="btn btn-secondary btn-sm"><Plus className="h-3.5 w-3.5" /> Add card</Link>
                <Thumbs cards={cards} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-sm text-muted">Looking for provider details, permissions, or sync history? <Link className="link" href="/connections">Open connections</Link>.</p>
    </>
  );
}
