import { ChartPie } from "lucide-react";
import Link from "next/link";
import { Empty, Notice, PageHeader, Panel, Stat, Tabs } from "@/components/ui";
import { categoryLabel } from "@/domain/categories";
import { dateShort, money, money0, pct } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { PERIODS, periodRange, walletAnalytics, type PeriodKey } from "@/services/analytics";

export const metadata = { title: "Analytics" };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await requireUser();
  const key = (Object.keys(PERIODS).includes((await searchParams).period ?? "") ? (await searchParams).period : "90d") as PeriodKey;
  const { from, to } = periodRange(key);
  const a = await walletAnalytics(user.id, from, to);
  const t = a.totals;
  const maxCat = Math.max(1, ...a.byCategory.map((c) => c.cents));
  const sim = a.txnSources.includes("sandbox");

  return (
    <>
      <PageHeader icon={<ChartPie />} title="Analytics" sub={`${dateShort(from)} – ${dateShort(to)} · ${a.days} days`} actions={<Link href="/settings#valuations" className="btn btn-secondary">Adjust point valuations</Link>} />
      <Tabs current={key} items={Object.entries(PERIODS).map(([k, label]) => ({ key: k, label, href: `/analytics?period=${k}` }))} />
      {sim && <div className="mb-4"><Notice tone="warn">This period includes <strong>simulated</strong> sandbox transactions. Figures are illustrative, not real.</Notice></div>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Panel title="Spend by category">
              {a.byCategory.length === 0 ? <p className="text-sm text-muted">No transactions in this period. Add them on a card page or connect an account.</p> : (
                <ul className="space-y-2">
                  {a.byCategory.map((c) => (
                    <li key={c.category} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
                      <span className="truncate">{categoryLabel(c.category)}</span>
                      <span className="h-2.5 overflow-hidden rounded-full bg-surface-2 ring-1 ring-line"><span className="block h-full rounded-full bg-accent" style={{ width: `${(c.cents / maxCat) * 100}%` }} /></span>
                      <span className="num text-right">{money0(c.cents)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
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
