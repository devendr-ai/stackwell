import Link from "next/link";
import { CheckCircle2, ExternalLink, RefreshCw } from "lucide-react";
import { activateRotatingAction } from "@/app/(app)/actions";
import { Submit } from "@/components/client";
import { categoryLabel } from "@/domain/categories";
import { money0 } from "@/lib/format";
import type { QuarterState, RotatingCard } from "@/services/rotating-status";

function Quarter({ c, q, back, isNext }: { c: RotatingCard; q: QuarterState; back: string; isNext?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${q.activated ? "border-good/30 bg-good-soft/50" : "border-line bg-surface-2"}`}>
      <div className="flex items-center justify-between gap-2 text-[12px] font-semibold uppercase tracking-wide text-muted"><span>{isNext ? "Next" : "Now"} · {q.label}</span>{q.activated && <span className="flex items-center gap-1 normal-case text-good"><CheckCircle2 className="h-3.5 w-3.5" /> Activated</span>}</div>
      {q.entry ? (
        <>
          <div className="mt-1 font-semibold">{c.multiplier}% on {q.entry.title}</div>
          <div className="mt-0.5 text-[12.5px] text-muted">{q.entry.categories.map((x) => categoryLabel(x).split(" (")[0]).join(", ")}{q.entry.exclusions.length ? ` · excludes ${q.entry.exclusions.join(", ")}` : ""}{c.capCents ? ` · up to ${money0(c.capCents)} in purchases` : ""}</div>
          {!q.activated && (q.canActivate ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {c.activateUrl && <a href={c.activateUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">Activate at {c.issuerName} <ExternalLink className="h-3.5 w-3.5" /></a>}
              <form action={activateRotatingAction}><input type="hidden" name="id" value={c.cardId} /><input type="hidden" name="rule" value={c.ruleKey} /><input type="hidden" name="quarter" value={q.quarter} /><input type="hidden" name="_back" value={back} /><Submit className="btn btn-secondary btn-sm" pendingText="Saving…">I&apos;ve activated</Submit></form>
            </div>
          ) : <div className="mt-2 text-[12.5px] text-muted">Activation opens {q.entry.activateFrom ?? "closer to the quarter"}.</div>)}
        </>
      ) : (
        <div className="mt-1 text-[13px] text-muted">{c.issuerName} hasn&apos;t published these categories yet. <Link href={`/wallet/${c.cardId}#rules`} className="link">Enter them on the card page</Link> once they&apos;re out.</div>
      )}
    </div>
  );
}

/** Quarterly 5% cards: this quarter and next, with activation. */
export function RotatingPanel({ cards, back }: { cards: RotatingCard[]; back: string }) {
  if (!cards.length) return null;
  return (
    <section className="card p-5" aria-label="Quarterly bonus categories">
      <h2 className="flex items-center gap-2 font-semibold"><RefreshCw className="h-4 w-4 text-accent" /> Quarterly 5% categories</h2>
      <p className="mt-0.5 text-sm text-muted">Activate each quarter with the card issuer, then tap “I&apos;ve activated” so Stackwell counts the 5% in recommendations.</p>
      <ul className="mt-4 space-y-4">{cards.map((c) => (
        <li key={c.cardId}>
          <div className="mb-2 font-medium">{c.name}{c.last4 ? <span className="num text-muted"> ••{c.last4}</span> : null}</div>
          <div className="grid gap-3 sm:grid-cols-2"><Quarter c={c} q={c.current} back={back} /><Quarter c={c} q={c.next} back={back} isNext /></div>
        </li>))}
      </ul>
    </section>
  );
}
