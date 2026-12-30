import Link from "next/link";
import { Receipt, Search } from "lucide-react";
import { HomeTabs } from "@/components/home-tabs";
import { Empty, Notice } from "@/components/ui";
import { CategoryIcon, MerchantAvatar } from "@/components/visuals";
import { CATEGORIES, categoryLabel } from "@/domain/categories";
import { dateShort, money } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { activity, type ActivityRow } from "@/services/activity";
import { PERIODS, periodRange, type PeriodKey } from "@/services/analytics";

export const metadata = { title: "Transactions" };
type SP = { q?: string; card?: string; category?: string; period?: string; limit?: string };

const KIND_LABEL: Partial<Record<ActivityRow["kind"], string>> = { refunded: "Refunded", card_fee: "Card fee", payment: "Payment", credit: "Refund or credit" };

function dayHeading(d: string) {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const key = (Object.keys(PERIODS).includes(sp.period ?? "") ? sp.period : "90d") as PeriodKey;
  const { from, to } = periodRange(key);
  const { rows, wallet } = await activity(user.id, from, to);
  const q = (sp.q ?? "").trim().toLowerCase();
  const filtered = rows.filter((r) => (!q || r.merchant.toLowerCase().includes(q)) && (!sp.card || r.cardId === sp.card) && (!sp.category || r.category === sp.category));
  const limit = Math.min(2000, Math.max(100, Number(sp.limit) || 150));
  const shown = filtered.slice(0, limit);
  const days = [...new Set(shown.map((r) => r.postedOn))];
  const qs = (extra: Record<string, string>) => `/transactions?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v) as [string, string][]), ...extra })}`;
  const sim = rows.some((r) => r.source === "sandbox");

  return (
    <>
      <HomeTabs />
      <form className="mb-3 flex items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-2.5 shadow-sm" role="search">
        <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />
        <label htmlFor="tq" className="sr-only">Search transactions</label>
        <input id="tq" name="q" defaultValue={sp.q ?? ""} placeholder="Search for a transaction" className="min-w-0 flex-1 bg-transparent outline-none" />
        {sp.period && <input type="hidden" name="period" value={sp.period} />}
        {sp.card && <input type="hidden" name="card" value={sp.card} />}
        {sp.category && <input type="hidden" name="category" value={sp.category} />}
      </form>
      <details className="mb-4">
        <summary className="cursor-pointer text-sm font-medium text-accent">Filters{sp.card || sp.category || sp.period ? " (on)" : ""}</summary>
        <form className="mt-2 flex flex-wrap items-end gap-2">
          {sp.q && <input type="hidden" name="q" value={sp.q} />}
          <label className="block"><span className="label">Period</span><select name="period" className="input w-auto" defaultValue={key}>{Object.entries(PERIODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="block"><span className="label">Card</span><select name="card" className="input w-auto" defaultValue={sp.card ?? ""}><option value="">All cards</option>{wallet.map((w) => <option key={w.uc.id} value={w.uc.id}>{w.displayName}{w.uc.last4 ? ` ••${w.uc.last4}` : ""}</option>)}</select></label>
          <label className="block"><span className="label">Category</span><select name="category" className="input w-auto" defaultValue={sp.category ?? ""}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
          <button className="btn btn-secondary">Apply</button>
          <Link href="/transactions" className="btn btn-ghost">Clear</Link>
        </form>
      </details>
      {sim && <div className="mb-4"><Notice tone="warn">Some transactions are <strong>simulated</strong> sandbox data.</Notice></div>}

      {shown.length === 0 ? <Empty art="analytics" title={rows.length ? "No transactions match" : "No transactions yet"}>{rows.length ? "Try a different search or clear the filters." : "Connect a bank under Accounts, or add transactions on a card page."}</Empty> : (
        <div className="space-y-5">
          {days.map((d) => (
            <section key={d} aria-label={dayHeading(d)}>
              <h2 className="mb-2 text-[13px] font-semibold text-muted">{dayHeading(d)}</h2>
              <ul className="card divide-y divide-line overflow-hidden">{shown.filter((r) => r.postedOn === d).map((r) => {
                const credit = r.amountCents < 0;
                return (
                  <li key={r.id} className="flex items-start gap-3 px-4 py-3">
                    <MerchantAvatar name={r.merchant} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{r.merchant}</div>
                      <div className="truncate text-[12.5px] text-muted"><span className="num">{r.last4 ?? "••••"}</span> · {r.cardName}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px]">
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 py-0.5 pl-0.5 pr-2 text-muted"><CategoryIcon id={r.category} size="sm" /><span className="max-w-[9rem] truncate">{categoryLabel(r.category).split(" (")[0]}</span></span>
                        {KIND_LABEL[r.kind] && <span className="rounded-full bg-info-soft px-2 py-0.5 font-medium text-info">{KIND_LABEL[r.kind]}</span>}
                        {r.portal && <span className="rounded-full bg-info-soft px-2 py-0.5 font-medium text-info">Card&apos;s travel portal</span>}
                      </div>
                      {r.priced?.better && <div className="mt-1 text-[12.5px] text-accent">{wallet.find((w) => w.uc.id === r.priced!.better!.cardId)?.displayName ?? r.priced.better.cardName} would earn {money(r.priced.better.valueCents)}</div>}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className={`num font-semibold ${credit ? "text-good" : ""}`}>{credit ? `−${money(-r.amountCents)}` : money(r.amountCents)}</div>
                      {r.refundedCents > 0 && r.kind === "purchase" && <div className="num text-[12px] text-muted">net {money(r.netCents)}</div>}
                      {r.priced && <div className="num text-[12px] text-muted">{r.priced.points != null ? `${r.priced.points.toLocaleString("en-US")} ${r.priced.unitLabel === "miles" ? "miles" : "pts"}` : money(r.priced.earnedCents)}</div>}
                      {r.priced && <span className="num mt-0.5 inline-block rounded-full bg-good-soft px-2 py-0.5 text-[12px] font-bold text-good">{r.priced.ratePct.toFixed(r.priced.ratePct % 1 ? 1 : 0)}%</span>}
                    </div>
                  </li>
                );
              })}</ul>
            </section>
          ))}
          {filtered.length > shown.length && <Link href={qs({ limit: String(limit + 150) })} className="btn btn-secondary w-full">Show more ({filtered.length - shown.length} left)</Link>}
          <p className="flex items-center gap-1.5 text-[12px] text-muted"><Receipt className="h-3.5 w-3.5" /> {dateShort(from)} – {dateShort(to)}. Rewards are estimates at your point valuations; offers and caps are not counted. Pending charges appear once they post.</p>
        </div>
      )}
    </>
  );
}
