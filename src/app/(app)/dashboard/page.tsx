import Link from "next/link";
import { ArrowRight, CalendarClock, CreditCard, Gift, Landmark, Percent, Plus, Sparkles, Tag, Wallet } from "lucide-react";
import { CardArt } from "@/components/card-art";
import { CardFan } from "@/components/card-fan";
import { Badge, Notice, Panel, Progress, SourceBadge, Stat } from "@/components/ui";
import { CategoryIcon, categoryHue, Donut, MerchantAvatar } from "@/components/visuals";
import { categoryLabel } from "@/domain/categories";
import { MERCHANTS } from "@/domain/merchants";
import { addDays, daysBetween, today } from "@/domain/dates";
import { recommend } from "@/domain/engine";
import { listConnections } from "@/integrations/service";
import { rate } from "@/lib/describe";
import { dateShort, inDays, money, money0, pct } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { benefitsOverview, listTrackers } from "@/services/benefits";
import { describeOfferReward, listOffers } from "@/services/offers";
import { engineInputs, listTransactions } from "@/services/wallet";

export const metadata = { title: "Overview" };
const TOP_CATEGORIES = ["dining", "groceries", "gas", "flights", "hotels", "online_shopping", "streaming", "other"];

export default async function Dashboard() {
  const user = await requireUser();
  const on = today();
  const first = user.name.split(" ")[0];
  const [{ wallet, cards, offers: engineOffers, preference }, offers, benefits, trackers, connections, txns] = await Promise.all([
    engineInputs(user.id, on), listOffers(user.id, { state: "open" }), benefitsOverview(user.id, on), listTrackers(user.id, on), listConnections(user.id), listTransactions(user.id, { from: addDays(on, -29), to: on }),
  ]);

  if (wallet.length === 0) {
    return (
      <>
        <section className="hero overflow-hidden rounded-3xl p-7 sm:p-10">
          <div className="grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <h1 className="text-3xl font-bold sm:text-4xl">Welcome, {first}</h1>
              <p className="mt-3 max-w-lg text-lg text-white/75">Add the banks and cards you use. Stackwell will show the best card for every purchase and keep track of your offers and credits.</p>
              <div className="mt-6 flex flex-wrap gap-3"><Link href="/accounts/add" className="btn bg-white px-5 text-[#0b1030] hover:bg-white/90"><Plus className="h-4 w-4" /> Add your first account</Link><Link href="/connections/new?provider=sandbox" className="btn border border-white/25 px-5 text-white hover:bg-white/10">Try with sample data</Link></div>
            </div>
            <CardFan cards={[{ id: "amex-gold", name: "Gold Card", issuer: "Sample" }, { id: "chase-sapphire-preferred", name: "Travel Rewards", issuer: "Sample" }, { id: "capital-one-savor", name: "Cash Rewards", issuer: "Sample" }]} />
          </div>
        </section>
        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {([[Landmark, "Add your accounts", "Pick your bank and tick the cards you hold. No card numbers or passwords.", "/accounts/add", "Add account"], [Sparkles, "Ask which card to use", "Enter a store or a category and get a ranked answer with the math.", "/recommend", "Find best card"], [Gift, "Track offers and credits", "Log offers and statement credits so nothing expires unused.", "/benefits", "Open benefits"]] as const).map(([Icon, t, d, href, cta], i) => (
            <li key={t} className="card flex flex-col p-5"><span aria-hidden className="grid h-11 w-11 place-items-center rounded-2xl bg-accent-soft text-accent"><Icon className="h-5 w-5" /></span><h2 className="mt-3 text-lg font-semibold">{i + 1}. {t}</h2><p className="mt-1 flex-1 text-sm text-muted">{d}</p><Link href={href} className="mt-4 inline-flex items-center gap-1 font-medium text-accent">{cta} <ArrowRight className="h-4 w-4" /></Link></li>
          ))}
        </ol>
      </>
    );
  }

  const active = wallet.filter((w) => w.uc.isActive);
  const withLimit = active.filter((w) => w.uc.creditLimitCents && w.uc.balanceCents != null);
  const totalBalance = withLimit.reduce((s, w) => s + (w.uc.balanceCents ?? 0), 0);
  const totalLimit = withLimit.reduce((s, w) => s + (w.uc.creditLimitCents ?? 0), 0);
  const util = totalLimit ? (totalBalance / totalLimit) * 100 : null;
  const hasRewards = active.some((w) => w.uc.rewardBalance != null);
  const rewardsValue = active.reduce((s, w) => s + (w.uc.rewardBalance ?? 0) * w.cpp, 0);
  const due = active.filter((w) => w.uc.dueDate && w.uc.dueDate >= on).sort((a, b) => a.uc.dueDate!.localeCompare(b.uc.dueDate!));
  const credits = benefits.filter((b) => !b.hidden && b.status.available && b.status.trackable && (b.status.remainingCents ?? 0) > 0).sort((a, b) => (a.status.daysLeft ?? 999) - (b.status.daysLeft ?? 999));
  const creditsLeft = credits.reduce((s, b) => s + (b.status.remainingCents ?? 0), 0);
  const expiring = offers.filter((o) => o.expiresOn).slice(0, 4);
  const openTrackers = trackers.filter((t) => t.state === "in_progress" || t.state === "at_risk");
  const unhealthy = connections.filter((c) => c.health === "error" || c.health === "reauth_required" || c.health === "stale");
  const hasSim = wallet.some((w) => w.uc.dataSource === "sandbox");
  const byId = new Map(wallet.map((w) => [w.uc.id, w]));

  const best = TOP_CATEGORIES.map((category) => ({ category, top: recommend(cards, { amountCents: 10000, category, date: on }, engineOffers, preference).best })).filter((b) => b.top);
  const spend = new Map<string, number>();
  for (const t of txns) if (t.amountCents > 0) spend.set(t.category, (spend.get(t.category) ?? 0) + t.amountCents);
  const spendRows = [...spend.entries()].sort((a, b) => b[1] - a[1]);
  const topSpend = spendRows.slice(0, 5);
  const restSpend = spendRows.slice(5).reduce((s, [, v]) => s + v, 0);
  const slices = [...topSpend.map(([c, v]) => ({ label: categoryLabel(c), value: v, hue: categoryHue(c) })), ...(restSpend ? [{ label: "Other categories", value: restSpend, hue: 220 }] : [])];
  const spendTotal = spendRows.reduce((s, [, v]) => s + v, 0);

  return (
    <>
      <section className="hero overflow-hidden rounded-3xl p-6 sm:p-8">
        <div className="grid items-center gap-6 lg:grid-cols-[1.25fr_1fr]">
          <div>
            <p className="text-white/70">Good to see you, {first}</p>
            <div className="mt-2 text-[13px] font-semibold uppercase tracking-wider text-white/60">{hasRewards ? "Rewards on hand" : "Credits left to use"}</div>
            <div className="num text-5xl font-bold">{hasRewards ? money0(rewardsValue) : money0(creditsLeft)}</div>
            <p className="mt-1 text-white/65">{hasRewards ? "estimated at your point valuations" : "across your cards this period"} · {active.length} active card{active.length === 1 ? "" : "s"}</p>
            <form action="/recommend" className="mt-6 flex max-w-md gap-2">
              <label className="sr-only" htmlFor="qm">Where are you shopping?</label>
              <input id="qm" name="merchant" list="dash-merchants" placeholder="Where are you shopping?" className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3.5 text-white placeholder:text-white/55 focus:outline-white" />
              <button className="btn bg-white px-4 text-[#0b1030] hover:bg-white/90"><Sparkles className="h-4 w-4" /> Best card</button>
            </form>
          </div>
          <Link href="/wallet" aria-label="Open wallet" className="block"><CardFan cards={active.slice(0, 3).map((w) => ({ id: w.uc.catalogCardId, name: w.card.name, issuer: w.card.issuerName, network: w.card.network, last4: w.uc.last4 }))} /></Link>
        </div>
      </section>

      <div className="mt-4 space-y-2">
        {unhealthy.map((c) => (
          <Notice key={c.id} tone={c.health === "stale" ? "warn" : "danger"} title={c.health === "reauth_required" ? `Reconnect ${c.institutionName}` : c.health === "stale" ? `${c.institutionName} has not synced recently` : `${c.institutionName} is failing to sync`}>
            Cards from this account show values from the last successful sync{c.lastSuccessAt ? ` (${dateShort(c.lastSuccessAt.toISOString().slice(0, 10))})` : " (none yet)"}. <Link className="underline" href="/accounts">Review account</Link>
          </Notice>
        ))}
        {hasSim && <Notice tone="warn">Some cards use <strong>simulated</strong> data from the sandbox bank. Totals include those values.</Notice>}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<Wallet className="h-4 w-4" />} label="Total balance" value={withLimit.length ? money0(totalBalance) : "—"} sub={withLimit.length ? `${withLimit.length} card${withLimit.length === 1 ? "" : "s"} with balances` : "No balances on file yet"} />
        <Stat icon={<Percent className="h-4 w-4" />} label="Utilization" value={util == null ? "—" : `${util.toFixed(0)}%`} tone={util != null && util > 30 ? "warn" : undefined} sub={util == null ? "Add a balance and limit" : `${money0(totalLimit - totalBalance)} available`} />
        <Stat icon={<Gift className="h-4 w-4" />} label="Credits to use" value={money0(creditsLeft)} tone={creditsLeft > 0 ? "good" : undefined} sub={`${credits.length} credit${credits.length === 1 ? "" : "s"} available now`} />
        <Stat icon={<Tag className="h-4 w-4" />} label="Open offers" value={offers.length} sub={`${offers.filter((o) => o.state === "activated").length} activated`} />
      </div>

      <Panel title="Your best card by category" sub="On a $100 purchase, with your valuations and activated offers." className="mt-6" actions={<Link href="/recommend" className="link text-sm">Check any store</Link>}>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {best.map(({ category, top }) => {
            const w = byId.get(top!.cardId);
            return (
              <li key={category}>
                <Link href={`/recommend?category=${category}`} className="flex h-full items-center gap-3 rounded-2xl border border-line bg-surface-2 p-3 transition-transform hover:-translate-y-0.5">
                  <CategoryIcon id={category} />
                  <span className="min-w-0 flex-1"><span className="block text-[12px] font-semibold uppercase tracking-wide text-muted">{categoryLabel(category).split(" (")[0].split(" & ")[0]}</span><span className="block truncate font-semibold">{top!.cardName}</span><span className="block text-[13px] text-good">{rate(top!.segments[0]?.multiplier ?? 0, top!.programKind)} · {pct(top!.effectiveRatePct)} back</span></span>
                  {w && <CardArt id={w.uc.catalogCardId} name={w.card.name} issuer={w.card.issuerName} size="sm" />}
                </Link>
              </li>
            );
          })}
        </ul>
      </Panel>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel title="Spending, last 30 days" className="lg:col-span-1" actions={<Link href="/analytics" className="link text-sm">Analytics</Link>}>
          {slices.length === 0 ? <p className="text-sm text-muted">No transactions yet. Add them on a card page, or try the sandbox bank to see this fill in.</p> : (
            <>
              <Donut slices={slices} center={money0(spendTotal)} sub="total spend" />
              <ul className="mt-4 space-y-1.5 text-sm">{slices.map((s) => <li key={s.label} className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: `hsl(${s.hue} 75% 52%)` }} /><span className="min-w-0 flex-1 truncate">{s.label}</span><span className="num text-muted">{money0(s.value)}</span></li>)}</ul>
            </>
          )}
        </Panel>

        <div className="space-y-6 lg:col-span-2">
          <div className="grid gap-6 md:grid-cols-2">
            <Panel title={<span className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-accent" /> Payments due</span>}>
              {due.length === 0 ? <p className="text-sm text-muted">No due dates on file.</p> : (
                <ul className="space-y-3">{due.slice(0, 3).map((w) => (
                  <li key={w.uc.id} className="flex items-center gap-3">
                    <CardArt id={w.uc.catalogCardId} name={w.card.name} issuer={w.card.issuerName} size="sm" />
                    <div className="min-w-0 flex-1"><Link href={`/wallet/${w.uc.id}`} className="block truncate font-medium hover:underline">{w.displayName}</Link><div className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted">Due {inDays(daysBetween(on, w.uc.dueDate!))} <SourceBadge source={w.uc.dataSource} /></div></div>
                    <div className="num font-semibold">{money(w.uc.statementBalanceCents)}</div>
                  </li>))}
                </ul>
              )}
            </Panel>
            <Panel title={<span className="flex items-center gap-2"><Gift className="h-4 w-4 text-good" /> Credits to use</span>} actions={<Link href="/benefits" className="link text-sm">All</Link>}>
              {credits.length === 0 ? <p className="text-sm text-muted">Nothing waiting. Credits needing enrollment or an open date are under Benefits.</p> : (
                <ul className="space-y-3">{credits.slice(0, 3).map((b) => (
                  <li key={b.item.uc.id + b.benefit.key} className="flex items-center gap-3"><CategoryIcon id={b.benefit.category} /><div className="min-w-0 flex-1"><div className="truncate font-medium">{b.benefit.name}</div><div className="text-[13px] text-muted">{b.item.displayName} · resets {inDays(b.status.daysLeft)}</div></div><div className="num font-semibold text-good">{money0(b.status.remainingCents)}</div></li>))}
                </ul>
              )}
            </Panel>
          </div>

          <Panel title={<span className="flex items-center gap-2"><Tag className="h-4 w-4 text-accent" /> Offers ending soon</span>} actions={<Link href="/offers" className="link text-sm">All offers</Link>}>
            {expiring.length === 0 ? <p className="text-sm text-muted">No open offers with an end date. <Link className="link" href="/offers?add=1">Add an offer</Link></p> : (
              <ul className="grid gap-3 sm:grid-cols-2">{expiring.map((o) => (
                <li key={o.id} className="flex items-center gap-3 rounded-2xl border border-line p-3"><MerchantAvatar name={o.merchant} /><div className="min-w-0 flex-1"><div className="truncate font-semibold">{o.merchant}</div><div className="truncate text-[13px] text-good">{describeOfferReward(o)}</div><div className="text-[12.5px] text-muted">ends {inDays(daysBetween(on, o.expiresOn!))}</div></div><Badge tone={o.state === "activated" ? "good" : "warn"}>{o.state === "activated" ? "On" : "Activate"}</Badge></li>))}
              </ul>
            )}
          </Panel>

          {openTrackers.length > 0 && (
            <Panel title={<span className="flex items-center gap-2"><CreditCard className="h-4 w-4 text-accent" /> Bonuses in progress</span>} actions={<Link href="/benefits#trackers" className="link text-sm">Manage</Link>}>
              <ul className="grid gap-4 md:grid-cols-2">{openTrackers.map((t) => (
                <li key={t.tracker.id}><div className="flex items-baseline justify-between gap-2"><span className="font-medium">{t.tracker.title}</span><span className="num text-sm text-muted">{money0(t.spentCents)} / {money0(t.tracker.spendRequiredCents)}</span></div><div className="my-1.5"><Progress pct={t.pct} tone={t.state === "at_risk" ? "warn" : "good"} label={`${t.tracker.title} progress`} /></div><div className="text-[13px] text-muted">{t.cardName} · {money0(t.remainingCents)} to go, {t.daysLeft} days left</div></li>))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
      <datalist id="dash-merchants">{MERCHANTS.map((m) => <option key={m.id} value={m.name} />)}</datalist>
    </>
  );
}
