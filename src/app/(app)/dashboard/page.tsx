import Link from "next/link";
import { Badge, CardTile, Empty, Notice, PageHeader, Panel, Progress, SourceBadge, Stat } from "@/components/ui";
import { CATEGORIES } from "@/domain/categories";
import { daysBetween, today } from "@/domain/dates";
import { listConnections } from "@/integrations/service";
import { dateShort, inDays, money, money0 } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { benefitsOverview, listTrackers } from "@/services/benefits";
import { describeOfferReward, listOffers } from "@/services/offers";
import { getWallet } from "@/services/wallet";

export const metadata = { title: "Overview" };

export default async function Dashboard() {
  const user = await requireUser();
  const on = today();
  const [wallet, offers, benefits, trackers, connections] = await Promise.all([getWallet(user.id), listOffers(user.id, { state: "open" }), benefitsOverview(user.id, on), listTrackers(user.id, on), listConnections(user.id)]);

  if (wallet.length === 0) {
    return (
      <>
        <PageHeader title={`Welcome, ${user.name.split(" ")[0]}`} sub="Three steps to get useful answers from Stackwell." />
        <ol className="grid gap-4 md:grid-cols-3">
          {[
            ["1. Add your cards", "Search the catalog or create a custom card. Only the last 4 digits are ever stored, and they are optional.", "/wallet/add", "Add a card"],
            ["2. Try a connection", "Use the built-in sandbox to see how syncing balances, transactions, and offers works. Sandbox data is simulated and labeled.", "/connections", "Open connections"],
            ["3. Ask which card to use", "Enter a merchant or category and get a ranked answer with the math shown.", "/recommend", "Find the best card"],
          ].map(([t, d, href, cta]) => (
            <li key={t} className="flex flex-col rounded-xl border border-line bg-surface p-5">
              <h2 className="font-semibold">{t}</h2>
              <p className="mt-1 flex-1 text-sm text-muted">{d}</p>
              <Link href={href} className="btn btn-secondary mt-4 w-fit">{cta}</Link>
            </li>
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
  const rewardsValue = active.reduce((s, w) => s + (w.uc.rewardBalance ?? 0) * w.cpp, 0);
  const hasRewards = active.some((w) => w.uc.rewardBalance != null);
  const due = active.filter((w) => w.uc.dueDate && w.uc.dueDate >= on).sort((a, b) => a.uc.dueDate!.localeCompare(b.uc.dueDate!));
  const credits = benefits.filter((b) => !b.hidden && b.status.available && b.status.trackable && (b.status.remainingCents ?? 0) > 0).sort((a, b) => (a.status.daysLeft ?? 999) - (b.status.daysLeft ?? 999));
  const creditsLeft = credits.reduce((s, b) => s + (b.status.remainingCents ?? 0), 0);
  const expiring = offers.filter((o) => o.expiresOn).slice(0, 5);
  const openTrackers = trackers.filter((t) => t.state === "in_progress" || t.state === "at_risk");
  const unhealthy = connections.filter((c) => c.health === "error" || c.health === "reauth_required" || c.health === "stale");
  const hasSim = wallet.some((w) => w.uc.dataSource === "sandbox");

  return (
    <>
      <PageHeader title="Overview" sub={`${active.length} active card${active.length === 1 ? "" : "s"} in your wallet.`} actions={<><Link href="/recommend" className="btn btn-primary">Find the best card</Link><Link href="/wallet/add" className="btn btn-secondary">Add card</Link></>} />

      <div className="mb-4 space-y-2">
        {unhealthy.map((c) => (
          <Notice key={c.id} tone={c.health === "stale" ? "warn" : "danger"} title={c.health === "reauth_required" ? `Reconnect ${c.institutionName}` : c.health === "stale" ? `${c.institutionName} has not synced recently` : `${c.institutionName} is failing to sync`}>
            Cards from this connection show values from the last successful sync{c.lastSuccessAt ? ` (${dateShort(c.lastSuccessAt.toISOString().slice(0, 10))})` : " (none yet)"}. <Link className="underline" href="/connections">Review connection</Link>
          </Notice>
        ))}
        {hasSim && <Notice tone="warn">Some cards use <strong>simulated</strong> data from the sandbox provider. Totals below include those values.</Notice>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total balance" value={withLimit.length ? money0(totalBalance) : "—"} sub={withLimit.length ? `across ${withLimit.length} card${withLimit.length === 1 ? "" : "s"} with balances on file` : "No balances on file yet"} />
        <Stat label="Utilization" value={util == null ? "—" : `${util.toFixed(0)}%`} tone={util != null && util > 30 ? "warn" : undefined} sub={util == null ? "Add a balance and limit to a card" : `${money0(totalLimit - totalBalance)} available of ${money0(totalLimit)}`} />
        <Stat label="Rewards on hand" value={hasRewards ? money0(rewardsValue) : "—"} sub={hasRewards ? "estimated at your point valuations" : "No reward balances on file"} />
        <Stat label="Credits left to use" value={money0(creditsLeft)} tone={creditsLeft > 0 ? "good" : undefined} sub={`${credits.length} credit${credits.length === 1 ? "" : "s"} available this period`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Quick check" sub="Which card should I use?">
          <form action="/recommend" className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <label className="sr-only" htmlFor="qm">Merchant</label>
            <input id="qm" name="merchant" className="input sm:col-span-2" placeholder="Merchant, e.g. Whole Foods" />
            <label className="sr-only" htmlFor="qc">Category</label>
            <select id="qc" name="category" className="input" defaultValue="">
              <option value="">or pick a category</option>
              {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <button className="btn btn-primary">Check</button>
          </form>
        </Panel>

        <Panel title="Payments due" actions={<Link href="/wallet" className="link text-sm">Wallet</Link>}>
          {due.length === 0 ? <p className="text-sm text-muted">No due dates on file. Add them on a card page, or connect an account.</p> : (
            <ul className="divide-y divide-line">
              {due.slice(0, 4).map((w) => (
                <li key={w.uc.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <Link href={`/wallet/${w.uc.id}`} className="font-medium hover:underline">{w.displayName}</Link>
                    <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted">Due {dateShort(w.uc.dueDate)} ({inDays(daysBetween(on, w.uc.dueDate!))}) · autopay {w.uc.autopay === "unknown" ? "not confirmed" : w.uc.autopay} <SourceBadge source={w.uc.dataSource} /></div>
                  </div>
                  <div className="num font-semibold">{money(w.uc.statementBalanceCents)}</div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Credits to use" actions={<Link href="/benefits" className="link text-sm">All benefits</Link>}>
          {credits.length === 0 ? <p className="text-sm text-muted">Nothing waiting. Credits that need enrollment or an open date are listed under Benefits.</p> : (
            <ul className="divide-y divide-line">
              {credits.slice(0, 5).map((b) => (
                <li key={b.item.uc.id + b.benefit.key} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{b.benefit.name}</div>
                    <div className="text-[13px] text-muted">{b.item.displayName} · resets {inDays(b.status.daysLeft)}</div>
                  </div>
                  <div className="num font-semibold text-accent">{money0(b.status.remainingCents)}</div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Offers expiring soon" actions={<Link href="/offers" className="link text-sm">All offers</Link>}>
          {expiring.length === 0 ? <p className="text-sm text-muted">No open offers with an end date. <Link className="link" href="/offers?add=1">Add an offer</Link></p> : (
            <ul className="divide-y divide-line">
              {expiring.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{o.merchant} <span className="font-normal text-muted">· {describeOfferReward(o)}</span></div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted">{o.cardName} · ends {inDays(daysBetween(on, o.expiresOn!))} <SourceBadge source={o.source} /></div>
                  </div>
                  <Badge tone={o.state === "activated" ? "good" : "warn"}>{o.state === "activated" ? "Activated" : "Not activated"}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Bonuses in progress" className="lg:col-span-2" actions={<Link href="/benefits#trackers" className="link text-sm">Manage</Link>}>
          {openTrackers.length === 0 ? <p className="text-sm text-muted">Track a welcome bonus or spending threshold to see your pace here.</p> : (
            <ul className="grid gap-4 md:grid-cols-2">
              {openTrackers.map((t) => (
                <li key={t.tracker.id}>
                  <div className="flex items-baseline justify-between gap-2"><span className="font-medium">{t.tracker.title}</span><span className="num text-sm text-muted">{money0(t.spentCents)} / {money0(t.tracker.spendRequiredCents)}</span></div>
                  <div className="my-1.5"><Progress pct={t.pct} tone={t.state === "at_risk" ? "warn" : "good"} label={`${t.tracker.title} progress`} /></div>
                  <div className="text-[13px] text-muted">{t.cardName} · {money0(t.remainingCents)} to go, {t.daysLeft} days left</div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Your cards" className="mt-6" actions={<Link href="/wallet" className="link text-sm">Open wallet</Link>}>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {active.slice(0, 6).map((w) => (
            <li key={w.uc.id}><Link href={`/wallet/${w.uc.id}`} className="flex items-center gap-3 rounded-lg p-1.5 hover:bg-surface-2"><CardTile name={w.card.name} issuer={w.card.issuerName} size="sm" /><span className="min-w-0"><span className="block truncate font-medium">{w.displayName}</span><span className="block truncate text-[13px] text-muted">{w.card.issuerName} · {w.program.name}</span></span></Link></li>
          ))}
        </ul>
        {active.length === 0 && <Empty title="No active cards">Mark a card active to include it in recommendations.</Empty>}
      </Panel>
    </>
  );
}
