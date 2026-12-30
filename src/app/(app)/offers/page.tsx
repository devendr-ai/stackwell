import { BadgeCheck, CalendarClock, ExternalLink, PiggyBank, RefreshCw, Tag, Wallet as WalletIcon } from "lucide-react";
import { offerTracking, reconcileOffers } from "@/services/offer-track";
import Link from "next/link";
import { Submit } from "@/components/client";
import { Back, Badge, Empty, Field, Notice, PageHeader, Progress, SourceBadge, Stat } from "@/components/ui";
import { MerchantAvatar } from "@/components/visuals";
import { daysBetween, today } from "@/domain/dates";
import { listConnections } from "@/integrations/service";
import { ISSUERS, issuerIdOf } from "@/domain/offer-text";
import { ago, dateShort, inDays, money, money0 } from "@/lib/format";
import { offerSyncStatus } from "@/services/browser-offers";
import { requireUser } from "@/lib/session";
import { describeOfferReward, listOffers, rankedOffers, type OfferState } from "@/services/offers";
import { getWallet } from "@/services/wallet";
import { createOfferAction, deleteOfferAction, offerFlagAction, offerStatusAction } from "../actions";

export const metadata = { title: "Offers" };
type SP = { q?: string; card?: string; state?: string; fav?: string; add?: string };
const STATES: [string, string][] = [["open", "Open"], ["available", "Not activated"], ["activated", "Activated"], ["used", "Used"], ["expired", "Expired"], ["all", "All"]];
const TONE: Record<OfferState, "good" | "warn" | "neutral" | "danger"> = { activated: "good", available: "warn", used: "neutral", expired: "danger" };
const LABEL: Record<OfferState, string> = { activated: "Added", available: "Not added yet", used: "Used", expired: "Expired" };

export default async function OffersPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const state = (STATES.find(([k]) => k === sp.state)?.[0] ?? "open") as OfferState | "all" | "open";
  await reconcileOffers(user.id).catch(() => undefined);
  const [offers, all, wallet, connections, sync, track] = await Promise.all([rankedOffers(user.id, { q: sp.q, cardId: sp.card, state, favorites: sp.fav === "1" }), listOffers(user.id, { state: "all" }), getWallet(user.id), listConnections(user.id), offerSyncStatus(user.id), offerTracking(user.id)]);
  const on = today();
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "add" && k !== "ok" && k !== "err") as [string, string][]);
  const back = `/offers${qs.size ? `?${qs}` : ""}`;
  const canActivate = new Set(wallet.filter((w) => connections.some((c) => c.id === w.uc.connectionId && c.status === "active" && c.scopes.includes("offers_activate"))).map((w) => w.uc.id));
  const hasSim = all.some((o) => o.source === "sandbox");
  const issuerUrl = new Map(wallet.map((w) => { const i = issuerIdOf(w.card.issuerName); return [w.uc.id, i ? { url: ISSUERS[i].offersUrl, name: ISSUERS[i].name } : null]; }));

  return (
    <>
      <PageHeader icon={<Tag />} title="Offers" sub="Card-linked merchant offers across your cards. Activated offers are included in best-card recommendations." />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat icon={<Tag className="h-4 w-4" />} label="Open offers" value={track.summary.openOffers} sub={`${track.summary.addedOffers} added to your cards`} />
        <Stat icon={<WalletIcon className="h-4 w-4" />} label="Offer value" value={money0(track.summary.offerValueCents)} sub="most you could get back" />
        <Stat icon={<PiggyBank className="h-4 w-4" />} label="Saved with offers" value={money0(track.summary.savedYearCents)} tone={track.summary.savedYearCents > 0 ? "good" : undefined} sub={`this year · ${money0(track.summary.savedLifetimeCents)} all time`} />
        <Stat icon={<CalendarClock className="h-4 w-4" />} label="Ending in 7 days" value={track.summary.endingSoon} tone={track.summary.endingSoon > 0 ? "warn" : undefined} sub="open offers" />
      </div>
      <div className="mb-4 space-y-2">
        {sync.cards.length > 0 && (
          <section className="card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-semibold"><RefreshCw className="h-4 w-4 text-accent" /> Offers from your banks</h2>
                <p className="mt-0.5 max-w-2xl text-sm text-muted">{sync.hasToken ? "Open each card's offers page while signed in; the Stackwell extension reads it and updates this list. Add offers at your bank: the extension picks up the change on your next visit." : "Install the Stackwell browser extension to bring in the offers your banks show you. It only reads the page; it never clicks anything at your bank."}</p>
              </div>
              {!sync.hasToken && <Link href="/settings#extension" className="btn btn-primary btn-sm">Set up extension</Link>}
            </div>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{sync.cards.map((c) => {
              const stale = c.stale;
              return (
                <li key={c.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{c.name}{c.last4 ? ` ••${c.last4}` : ""}</span>
                    <span className={`block text-[12.5px] ${stale ? "text-warn" : "text-muted"}`}>{c.syncedAt ? `${c.count} offers · ${c.notAdded} not added · synced ${ago(c.syncedAt)}` : "Not synced yet"}</span>
                  </span>
                  <a href={c.offersUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm shrink-0">{stale ? "Refresh" : "Open"} <ExternalLink className="h-3.5 w-3.5" /></a>
                </li>);
            })}</ul>
          </section>
        )}
        {all.some((o) => o.source === "manual") && <Notice tone="info">Offers marked <strong>Manual</strong> were typed in by you. “Mark activated” only records what you did; it does not activate anything with the issuer.</Notice>}
        {hasSim && <Notice tone="warn">Offers labeled <strong>Simulated</strong> come from the sandbox provider and are not real.</Notice>}
      </div>

      {wallet.length === 0 ? <Empty art="offers" title="Add a card first" action={<Link href="/wallet/add" className="btn btn-primary">Add a card</Link>}>Offers belong to a card in your wallet.</Empty> : (
        <>
          <details open={sp.add === "1" || all.length === 0} className="card mb-6">
            <summary className="cursor-pointer px-4 py-3 font-semibold">Add an offer</summary>
            <form action={createOfferAction} className="grid gap-3 border-t border-line p-4 sm:grid-cols-2 lg:grid-cols-4">
              <Back href={back} />
              <Field label="Card"><select name="userCardId" className="input" required>{wallet.filter((w) => w.uc.isActive).map((w) => <option key={w.uc.id} value={w.uc.id}>{w.displayName}</option>)}</select></Field>
              <Field label="Merchant"><input name="merchant" className="input" required maxLength={80} /></Field>
              <Field label="Reward type"><select name="rewardKind" className="input"><option value="percent">Percent back</option><option value="fixed_cash">Fixed dollars back</option><option value="fixed_points">Fixed bonus points</option><option value="points_per_dollar">Extra points per $1</option></select></Field>
              <Field label="Reward value" hint="10 = 10%, $10, or 10 points."><input name="rewardValue" className="input" inputMode="decimal" required /></Field>
              <Field label="Minimum spend ($)"><input name="minSpend" className="input" inputMode="decimal" /></Field>
              <Field label="Maximum reward ($)"><input name="maxReward" className="input" inputMode="decimal" /></Field>
              <Field label="Expires"><input type="date" name="expiresOn" className="input" min={on} /></Field>
              <Field label="Remind me (days before)" hint="Blank uses your default."><input name="reminderDays" className="input" inputMode="numeric" /></Field>
              <Field label="Terms summary" className="sm:col-span-2 lg:col-span-3"><input name="terms" className="input" maxLength={400} placeholder="e.g. Online only, one use" /></Field>
              <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="activated" /> Already activated with issuer</label>
              <div className="sm:col-span-2 lg:col-span-4"><Submit pendingText="Saving…">Save offer</Submit></div>
            </form>
          </details>

          {track.savings.length > 0 && (
            <details className="card mb-6 p-4">
              <summary className="flex cursor-pointer items-center gap-2 font-semibold"><PiggyBank className="h-4 w-4 text-good" /> Offer credits received <span className="num font-normal text-muted">· {money(track.summary.savedYearCents)} this year</span></summary>
              <ul className="mt-3 divide-y divide-line text-sm">{track.savings.slice(0, 30).map((x, i) => (
                <li key={i} className="flex items-center gap-3 py-2"><span className="w-16 shrink-0 text-muted">{dateShort(x.postedOn)}</span><span className="min-w-0 flex-1 truncate">{x.merchant}{!x.matched && <span className="text-muted"> · not matched to an offer</span>}</span><span className="num font-semibold text-good">{money(x.amountCents)}</span></li>))}
              </ul>
              <p className="mt-2 text-[12px] text-muted">Found in your synced card activity. Matched credits mark their offer as used automatically.</p>
            </details>
          )}
          <form className="mb-4 flex flex-wrap items-end gap-2" role="search">
            <label className="block"><span className="label">Search</span><input name="q" defaultValue={sp.q ?? ""} className="input w-48" placeholder="Merchant or terms" /></label>
            <label className="block"><span className="label">Card</span><select name="card" className="input w-auto" defaultValue={sp.card ?? ""}><option value="">All cards</option>{wallet.map((w) => <option key={w.uc.id} value={w.uc.id}>{w.displayName}</option>)}</select></label>
            <label className="block"><span className="label">Status</span><select name="state" className="input w-auto" defaultValue={state}>{STATES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="flex items-center gap-2 pb-2.5 text-sm"><input type="checkbox" name="fav" value="1" defaultChecked={sp.fav === "1"} /> Favorites only</label>
            <button className="btn btn-secondary">Apply</button>
            {qs.size > 0 && <Link href="/offers" className="btn btn-ghost">Clear</Link>}
          </form>

          {offers.length === 0 ? <Empty art="offers" title={all.length ? "No offers match these filters" : "No offers yet"}>{all.length ? "Try a different status or clear the filters." : "Add the offers you see in your issuer's app to track activation and expiry in one place."}</Empty> : (
            (() => {
              const tile = (o: (typeof offers)[number]) => {
                const left = o.expiresOn ? daysBetween(on, o.expiresOn) : null;
                const open = o.state === "available" || o.state === "activated";
                return (
                  <li key={o.id} className={`card card-hover flex flex-col p-5 ${open ? "" : "opacity-75"}`}>
                    <div className="flex flex-1 flex-col gap-4">
                      <div className="min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <MerchantAvatar name={o.merchant} size="lg" />
                          <div className="flex flex-wrap justify-end gap-1.5"><Badge tone={TONE[o.state]}>{LABEL[o.state]}</Badge><SourceBadge source={o.source} />{o.favorite && <Badge tone="info">Favorite</Badge>}</div>
                        </div>
                        <div className="mt-3 min-w-0">
                        <h2 className="truncate text-[15px] font-semibold text-muted">{o.merchant}</h2>
                        {o.relevance.reason && <div className="mt-0.5 text-[12px] font-medium text-accent">{o.relevance.reason}</div>}
                        <div className="display mt-0.5 text-2xl font-bold leading-tight text-good">{describeOfferReward(o)}</div>
                        <div className="mt-1 text-[13px] text-muted">{[o.cardName, o.minSpendCents ? `min spend ${money0(o.minSpendCents)}` : null, o.expiresOn ? `${o.state === "expired" ? "expired" : "expires"} ${dateShort(o.expiresOn)}${open && left != null ? ` (${inDays(left)})` : ""}` : "no end date on file", o.usedOn ? `used ${dateShort(o.usedOn)}` : null].filter(Boolean).join(" · ")}</div>
                        {(() => {
                          const pr = track.progress.get(o.id);
                          if (o.state === "used" && o.savedCents) return <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-good-soft px-2.5 py-1 text-[12.5px] font-semibold text-good"><BadgeCheck className="h-3.5 w-3.5" /> Credit posted {money(o.savedCents)}{o.usedOn ? ` · ${dateShort(o.usedOn)}` : ""}</div>;
                          if (!pr || o.state !== "activated") return null;
                          if (o.minSpendCents) return <div className="mt-2"><Progress pct={pr.pct ?? 0} tone={pr.qualified ? "good" : "warn"} label={`${o.merchant} offer progress`} /><div className="num mt-1 text-[12.5px] text-muted">{pr.qualified ? <span className="font-semibold text-good">Qualified: {money(pr.earnedCents)} credit expected</span> : <>Spent {money(pr.spentCents)} of {money(o.minSpendCents)}</>}{pr.purchases ? ` · ${pr.purchases} purchase${pr.purchases === 1 ? "" : "s"} since added` : " · no purchases yet"}</div></div>;
                          return pr.purchases ? <div className="mt-2 text-[12.5px] font-semibold text-good">{money(pr.spentCents)} spent here since added · about {money(pr.earnedCents)} back expected</div> : null;
                        })()}
                        {o.terms && <p className="mt-1 line-clamp-2 text-[13px] text-muted">{o.terms}</p>}
                        </div>
                      </div>
                      <div className="mt-auto flex flex-wrap items-center gap-2">
                        {o.state === "available" && o.source === "browser" && issuerUrl.get(o.userCardId) && <a href={issuerUrl.get(o.userCardId)!.url} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">Add at {issuerUrl.get(o.userCardId)!.name} <ExternalLink className="h-3.5 w-3.5" /></a>}
                        {o.state === "available" && o.source !== "browser" && (o.source !== "manual" && canActivate.has(o.userCardId)
                          ? <form action={offerStatusAction}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="via" value="provider" /><Back href={back} /><Submit className="btn btn-primary btn-sm" pendingText="Activating…">Activate{o.source === "sandbox" ? " (simulated)" : ""}</Submit></form>
                          : <form action={offerStatusAction}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="activated" /><Back href={back} /><Submit className="btn btn-primary btn-sm">Mark activated</Submit></form>)}
                        {o.state === "activated" && <form action={offerStatusAction}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="used" /><Back href={back} /><Submit className="btn btn-secondary btn-sm">Mark used</Submit></form>}
                        {o.state === "activated" && o.source === "manual" && <form action={offerStatusAction}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="available" /><Back href={back} /><Submit className="btn btn-ghost btn-sm">Undo</Submit></form>}
                        {o.state === "used" && <form action={offerStatusAction}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="activated" /><Back href={back} /><Submit className="btn btn-ghost btn-sm">Not used</Submit></form>}
                        <form action={offerFlagAction}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="favorite" value={String(!o.favorite)} /><Back href={back} /><Submit className="btn btn-ghost btn-sm" pendingText="…">{o.favorite ? "Unfavorite" : "Favorite"}</Submit></form>
                      </div>
                    </div>
                    <details className="mt-2 text-sm">
                      <summary className="link cursor-pointer text-[13px]">Reminder and more</summary>
                      <div className="mt-2 flex flex-wrap items-end gap-3">
                        {open && <form action={offerFlagAction} className="flex items-end gap-2"><input type="hidden" name="id" value={o.id} /><Back href={back} /><label className="block"><span className="label">Remind me (days before expiry)</span><input name="reminderDays" className="input w-28" inputMode="numeric" defaultValue={o.reminderDays ?? ""} placeholder="Default" /></label><Submit className="btn btn-secondary btn-sm">Save</Submit></form>}
                        <form action={deleteOfferAction}><input type="hidden" name="id" value={o.id} /><Back href={back} /><Submit className="btn btn-danger btn-sm" confirm="Delete this offer?">Delete</Submit></form>
                        <Link className="link text-[13px]" href={`/recommend?merchant=${encodeURIComponent(o.merchant)}${o.minSpendCents ? `&amount=${o.minSpendCents / 100}` : ""}`}>Check best card for {o.merchant}</Link>
                      </div>
                    </details>
                  </li>
                );
              };
              const focused = !sp.q && !sp.card && sp.fav !== "1";
              const picked = focused ? offers.filter((o) => o.relevance.tier !== "other") : offers;
              const rest = focused ? offers.filter((o) => o.relevance.tier === "other") : [];
              return (
                <>
                  {focused && <h2 className="mb-3 flex items-baseline gap-2 font-semibold">Picked for you <span className="text-sm font-normal text-muted">stores you shop at, then popular brands</span></h2>}
                  {picked.length > 0 ? <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{picked.map(tile)}</ul> : <p className="text-sm text-muted">None of these offers are at stores you shop at or at well-known brands.</p>}
                  {rest.length > 0 && (
                    <details className="mt-6 rounded-2xl border border-line bg-surface">
                      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">{rest.length} offer{rest.length === 1 ? "" : "s"} at other brands <span className="font-normal text-muted">· or search by name above</span></summary>
                      <ul className="grid gap-4 border-t border-line p-4 sm:grid-cols-2 xl:grid-cols-3">{rest.map(tile)}</ul>
                    </details>
                  )}
                </>
              );
            })()
          )}
        </>
      )}
    </>
  );
}
