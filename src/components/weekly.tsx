import Link from "next/link";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { money, money0 } from "@/lib/format";
import type { weeklyInsights } from "@/services/activity";

type Weekly = Awaited<ReturnType<typeof weeklyInsights>>;
const DAY = ["S", "M", "T", "W", "T", "F", "S"];
const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Earned / missed / spent for one week, with a daily spend chart and a dot on days a better card was in the wallet. */
export function WeeklyCard({ w }: { w: Weekly }) {
  const max = Math.max(1, ...w.days.map((d) => d.spentCents));
  const label = w.offset === 0 ? "This week" : w.offset === -1 ? "Last week" : `${-w.offset} weeks ago`;
  const arrow = "grid h-8 w-8 place-items-center rounded-full border border-line text-muted hover:text-ink";
  return (
    <section className="card p-5" aria-label="Weekly insights">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-accent" aria-hidden />
        <div className="min-w-0 flex-1"><h2 className="font-semibold">Weekly insights</h2><p className="text-[12.5px] text-muted">{short(w.from)} – {short(w.to)} · {label}</p></div>
        <Link href={`/dashboard?week=${w.offset - 1}`} aria-label="Previous week" className={arrow} scroll={false}><ChevronLeft className="h-4 w-4" /></Link>
        {w.offset < 0 ? <Link href={`/dashboard?week=${w.offset + 1}`} aria-label="Next week" className={arrow} scroll={false}><ChevronRight className="h-4 w-4" /></Link> : <span aria-hidden className={`${arrow} opacity-30`}><ChevronRight className="h-4 w-4" /></span>}
      </div>
      {w.purchases === 0 ? <p className="mt-4 text-sm text-muted">No purchases on file for this week.</p> : (
        <>
          <p className="mt-3 text-[15px]">You earned <strong>{money(w.earnedCents)}</strong>{w.missedCents > 0 ? <>, but missed <strong className="text-warn">{money(w.missedCents)}</strong>.</> : ", using your best card every time."}</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Link href="/transactions?period=30d" className="rounded-xl bg-good-soft px-3 py-2.5 text-center"><div className="display num text-xl font-bold text-good">{money(w.earnedCents)}</div><div className="text-[12px] font-medium text-good">Earned ›</div></Link>
            <Link href="/missed-rewards" className="rounded-xl bg-warn-soft px-3 py-2.5 text-center"><div className="display num text-xl font-bold text-warn">{money(w.missedCents)}</div><div className="text-[12px] font-medium text-warn">Missed ›</div></Link>
            <Link href="/transactions?period=30d" className="rounded-xl bg-surface-2 px-3 py-2.5 text-center"><div className="display num text-xl font-bold">{money0(w.spentCents)}</div><div className="text-[12px] font-medium text-muted">Spent ›</div></Link>
          </div>
          <div className="mt-4 grid grid-cols-7 items-end gap-2" role="img" aria-label={`Daily spend: ${w.days.map((d) => `${short(d.date)} ${money0(d.spentCents)}${d.wrongCard ? " (wrong card)" : ""}`).join(", ")}`}>
            {w.days.map((d, i) => (
              <div key={d.date} className="flex flex-col items-center gap-1">
                <span className="num h-4 text-[11px] font-semibold text-muted">{d.spentCents ? money0(d.spentCents) : ""}</span>
                <div className="flex h-28 w-full items-end justify-center"><div className="w-full max-w-7 rounded-t-md [background:linear-gradient(180deg,#f0683f,#c8401c)]" style={{ height: d.spentCents ? `${Math.max(6, (d.spentCents / max) * 100)}%` : "2px", opacity: d.spentCents ? 1 : 0.25 }} /></div>
                <span className="text-[12px] text-muted">{DAY[i]}</span>
                <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${d.wrongCard ? "bg-[#f5a524]" : "bg-transparent"}`} />
              </div>
            ))}
          </div>
          <p className="mt-1 flex items-center gap-1.5 text-[12px] text-muted"><span className="h-1.5 w-1.5 rounded-full bg-[#f5a524]" /> Wrong card: another card in your wallet would have earned more</p>
        </>
      )}
    </section>
  );
}
