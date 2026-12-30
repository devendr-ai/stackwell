import Link from "next/link";
import { AlertTriangle, ArrowUpRight, BadgePercent, CalendarClock, Gift, Tag, Target, X } from "lucide-react";
import type { DoNextItem, DoNextKind } from "@/domain/do-next";
import { hideDoNextAction } from "@/app/(app)/actions";
import { Submit } from "@/components/client";

const ICON: Record<DoNextKind, typeof Gift> = { reconnect: AlertTriangle, activate: BadgePercent, credit: Gift, bonus: Target, renewal: CalendarClock, offer: Tag };
const TINT: Record<DoNextKind, string> = { reconnect: "bg-danger-soft text-danger", activate: "bg-warn-soft text-warn", credit: "bg-good-soft text-good", bonus: "bg-accent-soft text-accent", renewal: "bg-warn-soft text-warn", offer: "bg-accent-soft text-accent" };

/** Top actions on Home. Renders nothing when there is nothing worth doing. */
export function DoNextCard({ items, total, back = "/dashboard" }: { items: DoNextItem[]; total: number; back?: string }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="do-next" className="card mt-4 p-4 sm:p-5">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 id="do-next" className="font-semibold">Do next</h2>
        {total > items.length && <Link href="/notifications" className="link text-sm">See all {total}</Link>}
      </div>
      <ul className="divide-y divide-line">
        {items.map((i) => {
          const Icon = ICON[i.kind];
          return (
            <li key={i.key} className="flex items-start gap-3 py-3">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${TINT[i.kind]}`}><Icon className="h-[18px] w-[18px]" aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-semibold">{i.title}</span>
                  {i.valueCents ? <span className="num text-[13px] font-semibold text-good">{`$${Math.round(i.valueCents / 100).toLocaleString("en-US")}`} at stake</span> : null}
                </div>
                <p className="text-[13px] text-muted">{i.detail}</p>
                <div className="mt-2 flex items-center gap-2">
                  {i.action.external
                    ? <a href={i.action.href} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">{i.action.label} <ArrowUpRight className="h-3.5 w-3.5" /></a>
                    : <Link href={i.action.href} className="btn btn-primary btn-sm">{i.action.label}</Link>}
                  {i.hideable && (
                    <form action={hideDoNextAction}>
                      <input type="hidden" name="key" value={i.key} /><input type="hidden" name="_back" value={back} />
                      <Submit className="btn btn-ghost btn-sm" pendingText="Hiding…"><X className="h-3.5 w-3.5" aria-hidden /> Hide</Submit>
                    </form>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
