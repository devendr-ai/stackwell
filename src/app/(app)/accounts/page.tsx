import Link from "next/link";
import { Plus, RefreshCw, Settings2, Trash2 } from "lucide-react";
import { BankAvatar } from "@/components/bank";
import { PlaidLinkButton } from "@/components/plaid-link";
import { Popover } from "@/components/popover";
import { CardArt } from "@/components/card-art";
import { Submit } from "@/components/client";
import { Badge, Empty, Notice, PageHeader } from "@/components/ui";
import { plaidAllowedFor, plaidProvider } from "@/integrations/plaid";
import { listConnections, type Health } from "@/integrations/service";
import { ago } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { getWallet, type WalletItem } from "@/services/wallet";
import { reconnectAction, removeCardsAction, syncAction } from "../actions";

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

  // A synced card Stackwell could not match to the catalog: generic art until the user says which card it is.
  const unknown = (w: WalletItem) => w.isCustom && !!w.uc.connectionId;
  const Thumbs = ({ cards }: { cards: WalletItem[] }) => (
    <div className="flex items-center gap-3">
      <span className="text-sm text-muted">{cards.length} card{cards.length === 1 ? "" : "s"}</span>
      <div className="flex -space-x-5">{cards.slice(0, 4).map((w) => <Link key={w.uc.id} href={`/wallet/${w.uc.id}`} title={unknown(w) ? `${w.displayName}: choose which card this is` : w.displayName} className="relative transition-transform hover:z-10 hover:-translate-y-0.5"><CardArt id={w.uc.catalogCardId} name={w.card.name} issuer={w.card.issuerName} size="sm" className="ring-2 ring-surface" />{unknown(w) && <span aria-hidden className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-warn text-[10px] font-bold text-white ring-2 ring-surface">?</span>}</Link>)}</div>
    </div>
  );

  return (
    <>
      <PageHeader title="Accounts" sub={total ? `${total} account${total === 1 ? "" : "s"} · ${lastSync ? `last sync ${ago(lastSync)}` : "no syncs yet"}` : "Add a bank to bring its cards into your wallet."} actions={<Link href="/accounts/add" className="btn btn-primary"><Plus className="h-4 w-4" /> Add account</Link>} />
      <div className="mb-6">{plaidProvider.info.status === "available" && plaidAllowedFor(user.email)
        ? <Notice tone="info" title="Two ways to add accounts">Connect a bank with Plaid to sync balances, due dates, and transactions automatically, or pick your bank and choose your cards to enter balances by hand. Manual tiles can be removed with the trash button. Stackwell never asks for bank passwords.</Notice>
        : <Notice tone="info" title="How accounts are added">Pick your bank and choose the cards you hold, then enter balances by hand. You can try automatic sync with the built-in sandbox bank; its data is simulated and labeled. Stackwell never asks for bank passwords.</Notice>}</div>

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
              {cards.some(unknown) && (
                <Link href={`/wallet/${cards.find(unknown)!.uc.id}`} className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-warn/30 bg-warn-soft px-3 py-2 text-sm text-warn hover:brightness-95">
                  <span><strong>{cards.filter(unknown).length} card{cards.filter(unknown).length === 1 ? "" : "s"} to identify.</strong> Tell Stackwell which card{cards.filter(unknown).length === 1 ? " this is" : "s these are"} to get the right rewards and picture.</span>
                  <span className="shrink-0 font-semibold">Start →</span>
                </Link>
              )}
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
                <Popover triggerLabel={`Remove ${bank} cards`} trigger={<Trash2 className="h-4 w-4" />} triggerClassName="grid h-9 w-9 cursor-pointer place-items-center rounded-xl bg-surface-2 text-muted hover:text-danger">
                    <p className="mb-2 text-[13px] text-muted">Removing a card deletes its offers, transactions, and benefit history. This cannot be undone.</p>
                    <ul className="space-y-1.5">
                      {cards.map((w) => (
                        <li key={w.uc.id}>
                          <form action={removeCardsAction} className="flex items-center gap-2">
                            <input type="hidden" name="id" value={w.uc.id} /><input type="hidden" name="_back" value="/accounts" />
                            <span className="min-w-0 flex-1 truncate text-sm">{w.displayName}{w.uc.last4 ? ` ·${w.uc.last4}` : ""}</span>
                            <Submit className="btn btn-danger btn-sm" pendingText="…" confirm={`Remove ${w.displayName}? This cannot be undone.`}>Remove</Submit>
                          </form>
                        </li>
                      ))}
                    </ul>
                    {cards.length > 1 && (
                      <form action={removeCardsAction} className="mt-3 border-t border-line pt-3">
                        {cards.map((w) => <input key={w.uc.id} type="hidden" name="id" value={w.uc.id} />)}<input type="hidden" name="_back" value="/accounts" />
                        <Submit className="btn btn-danger btn-sm w-full" pendingText="Removing…" confirm={`Remove all ${cards.length} ${bank} cards? This cannot be undone.`}>Remove all {cards.length} cards</Submit>
                      </form>
                    )}
                </Popover>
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
