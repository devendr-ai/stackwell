import { CalendarClock, Repeat } from "lucide-react";
import { HomeTabs } from "@/components/home-tabs";
import { Empty, Panel } from "@/components/ui";
import { MerchantAvatar } from "@/components/visuals";
import { daysBetween, today } from "@/domain/dates";
import { dateShort, inDays, money, money0 } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { recurringCharges } from "@/services/recurring";

export const metadata = { title: "Recurring" };
const CAD = { weekly: "Weekly", monthly: "Monthly", quarterly: "Every 3 months", yearly: "Yearly" } as const;

export default async function RecurringPage() {
  const user = await requireUser();
  const on = today();
  const { items, monthly, monthlyCents } = await recurringCharges(user.id, on);
  const max = Math.max(1, ...monthly.map((m) => m.cents));
  const soon = items.filter((i) => daysBetween(on, i.nextOn) <= 30);
  const later = items.filter((i) => daysBetween(on, i.nextOn) > 30);
  const better = items.filter((i) => i.best);

  const row = (i: (typeof items)[number]) => (
    <li key={i.key} className="flex items-start gap-3 py-3">
      <MerchantAvatar name={i.merchant} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{i.merchant}</div>
        <div className="truncate text-[12.5px] text-muted">{CAD[i.cadence]} · <span className="num">{i.last4 ?? "••••"}</span> {i.cardName}</div>
        {i.best && <div className="mt-0.5 text-[12.5px] text-accent">Charge it to {i.best.name}: {money(i.best.valueCents)} back ({i.best.ratePct.toFixed(1)}%) instead of {money(i.earnedCents)}</div>}
      </div>
      <div className="shrink-0 text-right">
        <div className="num font-semibold">{money(i.amountCents)}</div>
        <div className="text-[12px] text-muted">next {inDays(daysBetween(on, i.nextOn))}</div>
      </div>
    </li>
  );

  return (
    <>
      <HomeTabs />
      {items.length === 0 ? <Empty art="analytics" title="No recurring charges found yet">Stackwell looks for the same store charging a similar amount on a steady schedule. It needs at least two charges, so give it a couple of months of synced purchases.</Empty> : (
        <>
          <section className="card p-5" aria-label="Recurring charges summary">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div><div className="display num text-4xl font-bold">{money0(monthlyCents)}<span className="text-lg font-semibold text-muted"> / month</span></div><div className="text-sm text-muted">{items.length} recurring charge{items.length === 1 ? "" : "s"} · about {money0(monthlyCents * 12)} a year</div></div>
              {better.length > 0 && <span className="rounded-full bg-accent-soft px-3 py-1 text-sm font-semibold text-accent">{better.length} could earn more on another card</span>}
            </div>
            <div className="mt-5 grid grid-cols-6 items-end gap-2" style={{ height: 140 }} role="img" aria-label={`Recurring charges per month: ${monthly.map((m) => `${m.month} ${money0(m.cents)}`).join(", ")}`}>
              {monthly.map((m) => (
                <div key={m.month} className="flex h-full flex-col items-center justify-end gap-1">
                  <span className="num text-[11px] font-semibold text-muted">{m.cents ? money0(m.cents) : ""}</span>
                  <span className="w-full max-w-9 rounded-t-md [background:linear-gradient(180deg,#f0683f,#c8401c)]" style={{ height: `${m.cents ? Math.max(4, (m.cents / max) * 100) : 1}%` }} />
                  <span className="text-[12px] text-muted">{new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}</span>
                </div>
              ))}
            </div>
          </section>
          {soon.length > 0 && <Panel className="mt-6" title={<span className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-accent" /> Next 30 days</span>}><ul className="divide-y divide-line">{soon.map(row)}</ul></Panel>}
          {later.length > 0 && <Panel className="mt-6" title={<span className="flex items-center gap-2"><Repeat className="h-4 w-4 text-accent" /> Later</span>}><ul className="divide-y divide-line">{later.map(row)}</ul></Panel>}
          <p className="mt-4 text-[12px] text-muted">Found from your card purchases since {dateShort(new Date(Date.parse(on) - 400 * 86400000).toISOString().slice(0, 10))}. Next dates are estimates from past timing. A subscription with no charge for two cycles is treated as cancelled.</p>
        </>
      )}
    </>
  );
}
