import { OffersBrowser, type BrowserGroup } from "@/components/offers-browser";
import { groupOffers } from "@/domain/offer-group";
import { merchantLogoUrl } from "@/catalog/brand-logos";
import { CalendarClock, ExternalLink, PiggyBank, RefreshCw, Tag, Wallet as WalletIcon } from "lucide-react";
import { offerTracking, reconcileOffers } from "@/services/offer-track";
import Link from "next/link";
import { Submit } from "@/components/client";
import { Back, Empty, Field, Notice, PageHeader, Stat } from "@/components/ui";
import { today } from "@/domain/dates";
import { ISSUERS, issuerIdOf } from "@/domain/offer-text";
import { ago, dateShort, money, money0 } from "@/lib/format";
import { offerSyncStatus } from "@/services/browser-offers";
import { requireUser } from "@/lib/session";
import { describeOfferReward, listOffers, rankedOffers } from "@/services/offers";
import { getWallet } from "@/services/wallet";
import { createOfferAction } from "../actions";

export const metadata = { title: "Offers" };
type SP = { q?: string; card?: string; state?: string; fav?: string; add?: string };

export default async function OffersPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  await reconcileOffers(user.id).catch(() => undefined);
  const [offers, all, wallet, sync, track] = await Promise.all([rankedOffers(user.id, { state: "all" }), listOffers(user.id, { state: "all" }), getWallet(user.id), offerSyncStatus(user.id), offerTracking(user.id)]);
  const on = today();
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "add" && k !== "ok" && k !== "err") as [string, string][]);
  const back = `/offers${qs.size ? `?${qs}` : ""}`;
  const hasSim = all.some((o) => o.source === "sandbox");
  const issuerUrlFor = (cardId: string) => { const w = wallet.find((x) => x.uc.id === cardId); const i = w ? issuerIdOf(w.card.issuerName) : null; return i ? { url: ISSUERS[i].offersUrl, name: ISSUERS[i].name } : null; };
  const groups: BrowserGroup[] = groupOffers(offers).map((g) => {
    const o = g.first;
    const prog = g.items.map((x) => track.progress.get(x.id)).filter(Boolean).sort((a, b) => (b!.pct ?? 0) - (a!.pct ?? 0))[0] ?? null;
    return {
      key: g.key, merchant: o.merchant, logo: merchantLogoUrl(o.merchant), reward: describeOfferReward(o), reason: o.relevance.reason, tier: o.relevance.tier, expiresOn: g.expiresOn, terms: o.terms, minSpendCents: o.minSpendCents,
      progress: prog ? { spentCents: prog.spentCents, pct: prog.pct, qualified: prog.qualified, earnedCents: prog.earnedCents, purchases: prog.purchases } : null,
      items: g.items.map((x) => { const iu = issuerUrlFor(x.userCardId); return { id: x.id, cardId: x.userCardId, cardName: x.cardName, state: x.state, source: x.source, addUrl: x.source === "browser" ? iu?.url ?? null : null, addLabel: iu?.name ?? null, savedCents: x.savedCents, usedOn: x.usedOn }; }),
    };
  });
  const issuerUrl = new Map(wallet.map((w) => { const i = issuerIdOf(w.card.issuerName); return [w.uc.id, i ? { url: ISSUERS[i].offersUrl, name: ISSUERS[i].name } : null]; }));
  void issuerUrl;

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
          {groups.length === 0 ? <Empty art="offers" title="No offers yet">Sync offers from your banks above, or add offers you see in your issuer&apos;s app.</Empty>
            : <OffersBrowser groups={groups} cards={wallet.filter((w) => w.uc.isActive).map((w) => ({ id: w.uc.id, name: w.displayName }))} initialQ={sp.q ?? ""} today={on} />}
        </>
      )}
    </>
  );
}
