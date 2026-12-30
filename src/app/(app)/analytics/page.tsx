import Link from "next/link";
import { HomeTabs } from "@/components/home-tabs";
import { Empty, Notice, Panel, Stat } from "@/components/ui";
import { CategoryIcon, categoryHue, Donut } from "@/components/visuals";
import { categoryLabel } from "@/domain/categories";
import { dateShort, money, money0, pct } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { insightsSeries, type Unit } from "@/services/activity";
import { walletAnalytics } from "@/services/analytics";

export const metadata = { title: "Insights" };

const UNITS: [Unit, string][] = [["week", "Week"], ["month", "Month"], ["quarter", "Quarter"], ["year", "Year"]];

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ unit?: string; at?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const unit = (UNITS.find(([u]) => u === sp.unit)?.[0] ?? "month") as Unit;
  const series = await insightsSeries(user.id, unit, sp.at != null ? Number(sp.at) : null);
  const cur = series.current;
  const from = cur.start, to = cur.end;
  const a = await walletAnalytics(user.id, from, to);
  const t = a.totals;
  const sim = a.txnSources.includes("sandbox");
  const maxBar = Math.max(1, ...series.periods.map((p) => p.spendCents));
  const top = series.categories.slice(0, 6);
  const restCents = series.categories.slice(6).reduce((s, c) => s + c.spendCents, 0);
  const slices = [...top.map((c) => ({ label: categoryLabel(c.category).split(" (")[0], value: c.spendCents, hue: categoryHue(c.category) })), ...(restCents ? [{ label: "Other categories", value: restCents, hue: 220 }] : [])];
  const rate = (e: number, s: number) => (s > 0 ? `${((e / s) * 100).toFixed(1)}%` : "—");
  const excludedTotal = series.excluded.fees + series.excluded.refunds + series.excluded.payments;

  return (
    <>
      <HomeTabs />
      <nav aria-label="Period" className="mx-auto mb-4 flex w-fit gap-1 rounded-full border border-line bg-surface p-1 text-sm font-semibold">
        {UNITS.map(([u, label]) => <Link key={u} href={`/analytics?unit=${u}`} aria-current={u === unit ? "page" : undefined} className={`rounded-full px-4 py-1.5 ${u === unit ? "text-white [background:linear-gradient(135deg,#f0683f,#c8401c)]" : "text-muted hover:text-ink"}`}>{label}</Link>)}
      </nav>
      {sim && <div className="mb-4"><Notice tone="warn">This period includes <strong>simulated</strong> sandbox transactions. Figures are illustrative, not real.</Notice></div>}

      <section className="card p-5" aria-label="Spend and rewards by period">
        <div className="grid grid-flow-col auto-cols-fr items-end gap-2" style={{ height: 170 }}>
          {series.periods.map((p, i) => (
            <Link key={p.start} href={`/analytics?unit=${unit}&at=${i}`} scroll={false} aria-current={i === series.selected ? "true" : undefined} aria-label={`${p.label}: ${money0(p.spendCents)} spend, ${money(p.earnedCents)} rewards`}
              className={`flex h-full flex-col items-center justify-end gap-1 rounded-xl px-1 pb-1 pt-2 ${i === series.selected ? "bg-accent-soft ring-1 ring-accent/40" : "hover:bg-surface-2"}`}>
              <span className="num text-[11px] font-semibold text-muted">{p.spendCents ? money0(p.spendCents) : ""}</span>
              <span className="w-full max-w-8 rounded-t-md [background:linear-gradient(180deg,#f0683f,#c8401c)]" style={{ height: `${p.spendCents ? Math.max(4, (p.spendCents / maxBar) * 100) : 1}%`, opacity: i === series.selected ? 1 : 0.55 }} />
              <span className="text-[12px] font-medium">{p.label}</span>
            </Link>
          ))}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4">
          <div><div className="display num text-3xl font-bold">{money0(cur.spendCents)}</div><div className="text-sm text-muted">Spend · {dateShort(from)} – {dateShort(to)}</div></div>
          <div><div className="display num text-3xl font-bold text-good">{money(cur.earnedCents)}</div><div className="flex items-center gap-2 text-sm text-muted">Rewards earned <span className="num rounded-full bg-good-soft px-2 py-0.5 text-[12px] font-bold text-good">{rate(cur.earnedCents, cur.spendCents)}</span></div></div>
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel title="Where it went">
          {slices.length === 0 ? <p className="text-sm text-muted">No purchases in this period.</p> : (
            <>
              <Donut slices={slices} center={money0(cur.spendCents)} sub="spend" />
              <ul className="mt-4 space-y-1.5 text-sm">{slices.map((s) => <li key={s.label} className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: `hsl(${s.hue} 75% 52%)` }} /><span className="min-w-0 flex-1 truncate">{s.label}</span><span className="num text-muted">{cur.spendCents ? Math.round((s.value / cur.spendCents) * 100) : 0}%</span></li>)}</ul>
            </>
          )}
        </Panel>
        <Panel title="Spending by category" sub="Tap a category to see its stores.">
          {series.categories.length === 0 ? <p className="text-sm text-muted">No purchases in this period.</p> : (
            <>
              <div className="grid grid-cols-[minmax(0,1fr)_5rem_4.5rem_3.5rem] gap-2 border-b border-line pb-2 text-[12px] font-medium text-muted"><span>Category</span><span className="text-right">Spend</span><span className="text-right">Rewards</span><span className="text-right">Rate</span></div>
              <ul className="divide-y divide-line">{series.categories.map((c) => (
                <li key={c.category}>
                  <details className="group">
                    <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_5rem_4.5rem_3.5rem] items-center gap-2 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
                      <span className="flex min-w-0 items-center gap-2"><span aria-hidden className="text-muted transition-transform group-open:rotate-90">›</span><CategoryIcon id={c.category} size="sm" /><span className="truncate font-medium">{categoryLabel(c.category).split(" (")[0]}</span></span>
                      <span className="num text-right">{money(c.spendCents)}</span><span className="num text-right text-good">{money(c.earnedCents)}</span><span className="num text-right font-semibold">{rate(c.earnedCents, c.spendCents)}</span>
                    </summary>
                    <ul className="mb-2 ml-9 space-y-1 text-[13px]">{c.merchants.slice(0, 12).map((m) => (
                      <li key={m.name} className="grid grid-cols-[minmax(0,1fr)_5rem_4.5rem_3.5rem] gap-2 text-muted"><span className="truncate">{m.name}{m.count > 1 ? ` ×${m.count}` : ""}</span><span className="num text-right">{money(m.spendCents)}</span><span className="num text-right">{money(m.earnedCents)}</span><span className="num text-right">{rate(m.earnedCents, m.spendCents)}</span></li>))}
                    </ul>
                  </details>
                </li>))}
              </ul>
              {excludedTotal > 0 && (
                <details className="mt-2 rounded-xl bg-surface-2 px-3 py-2 text-sm">
                  <summary className="cursor-pointer font-medium">Excluded: {money(excludedTotal)}</summary>
                  <ul className="mt-1.5 space-y-1 text-[13px] text-muted">
                    {series.excluded.payments > 0 && <li className="flex justify-between"><span>Card payments</span><span className="num">{money(series.excluded.payments)}</span></li>}
                    {series.excluded.refunds > 0 && <li className="flex justify-between"><span>Refunds and credits</span><span className="num">{money(series.excluded.refunds)}</span></li>}
                    {series.excluded.fees > 0 && <li className="flex justify-between"><span>Card fees and interest</span><span className="num">{money(series.excluded.fees)}</span></li>}
                  </ul>
                  <p className="mt-1.5 text-[12px] text-muted">Not spending: no card earns rewards on them. Refunds are already subtracted from the purchases they belong to.</p>
                </details>
              )}
            </>
          )}
        </Panel>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Card value, {dateShort(from)} – {dateShort(to)} <Link href="/settings#valuations" className="ml-2 text-sm font-normal text-accent">Adjust point valuations</Link></h2>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Rewards earned (est.)" value={money0(t.rewardsCents)} sub={t.spendCents ? `${pct((t.rewardsCents / t.spendCents) * 100)} on ${money0(t.spendCents)} of spend` : "no transactions in period"} />
        <Stat label="Benefits used" value={money0(t.benefitsCents)} sub="credits you recorded" />
        <Stat label="Fees" value={money0(t.feeCents)} sub="annual fees, prorated to the period" />
        <Stat label="Estimated net value" value={money0(t.netCents)} tone={t.netCents >= 0 ? "good" : "danger"} sub="rewards + benefits − fees" />
      </div>

      {a.lines.length === 0 ? <div className="mt-6"><Empty art="analytics" title="No cards yet" action={<Link href="/wallet/add" className="btn btn-primary">Add a card</Link>}>Analytics appear once you have cards in your wallet.</Empty></div> : (
        <>
          <Panel title="By card" className="mt-6">
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Card</th><th className="text-right">Spend</th><th className="text-right">Rewards</th><th className="text-right">Benefits</th><th className="text-right">Fees</th><th className="text-right">Net</th></tr></thead>
                <tbody>
                  {a.lines.map((l) => (
                    <tr key={l.cardId}>
                      <td><Link className="font-medium hover:underline" href={`/wallet/${l.cardId}`}>{l.cardName}</Link>{!l.isActive && <span className="text-muted"> (inactive)</span>}<div className="text-[12.5px] text-muted">{l.txnCount} transaction{l.txnCount === 1 ? "" : "s"} · {l.feeNote}</div></td>
                      <td className="num text-right">{money0(l.spendCents)}</td><td className="num text-right">{money(l.rewardsCents)}</td><td className="num text-right">{money(l.benefitsCents)}</td><td className="num text-right">{l.feeCents ? `−${money(l.feeCents)}` : "—"}</td>
                      <td className={`num text-right font-semibold ${l.netCents < 0 ? "text-danger" : "text-accent"}`}>{money(l.netCents)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold"><td>Total</td><td className="num text-right">{money0(t.spendCents)}</td><td className="num text-right">{money(t.rewardsCents)}</td><td className="num text-right">{money(t.benefitsCents)}</td><td className="num text-right">−{money(t.feeCents)}</td><td className="num text-right">{money(t.netCents)}</td></tr>
                </tbody>
              </table>
            </div>
          </Panel>

          <div className="mt-6">
            <Panel title="How these numbers are calculated">
              <dl className="space-y-3 text-sm">
                <div><dt className="font-medium">Rewards earned</dt><dd className="text-muted">Each transaction on file is priced with the earning rule that applies to its category or merchant, then converted with your cents-per-point valuation. Offers are not included, because Stackwell cannot see which were redeemed. Spending caps are not applied to past transactions, which can slightly overstate capped categories.</dd></div>
                <div><dt className="font-medium">Benefits used</dt><dd className="text-muted">The total of benefit usage you recorded with a date inside the period, at the dollar amount you entered.</dd></div>
                <div><dt className="font-medium">Fees</dt><dd className="text-muted">Each card&apos;s annual fee × days held in the period ÷ 365. First-year fee waivers are not applied.</dd></div>
                <div><dt className="font-medium">Estimated net value</dt><dd className="text-muted">Rewards + benefits − fees. It depends on how complete your transactions and benefit records are; cards with no transactions show only fees.</dd></div>
              </dl>
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
