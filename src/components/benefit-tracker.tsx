import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CardArt } from "@/components/card-art";
import type { BenefitTracker, TrackerCard } from "@/services/benefit-tracker";
import type { Worth } from "@/domain/benefit-worth";

const d0 = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
const TONE: Record<Worth["tone"], string> = { good: "text-good", warn: "text-warn", danger: "text-danger", neutral: "text-muted" };

/** Redeemed as a fill, the fee as a marker, the year's credit value as the full track. */
function WorthBar({ redeemed, fee, value, label }: { redeemed: number; fee: number; value: number; label: string }) {
  const max = Math.max(value, fee, redeemed, 1);
  const covered = fee > 0 && redeemed >= fee;
  return (
    <div>
      <div className="relative h-2.5 rounded-full bg-surface-2" role="img" aria-label={`${label}: ${d0(redeemed)} redeemed${fee ? `, ${d0(fee)} fee` : ""}, ${d0(value)} estimated value a year`}>
        <div className={`h-full rounded-full ${covered ? "bg-good" : "[background:linear-gradient(90deg,#f0683f,#c8401c)]"}`} style={{ width: `${Math.min(100, (redeemed / max) * 100)}%` }} />
        {fee > 0 && <div className="absolute -top-1 h-[18px] w-0.5 rounded bg-ink" style={{ left: `calc(${Math.min(100, (fee / max) * 100)}% - 1px)` }} />}
      </div>
      <div className="num mt-1.5 grid grid-cols-3 text-[12.5px]">
        <div><div className="font-bold">{d0(redeemed)}</div><div className="text-muted">Redeemed</div></div>
        <div className="text-center">{fee > 0 && <><div className="font-bold">{d0(fee)}</div><div className="text-muted">Annual fee</div></>}</div>
        <div className="text-right"><div className="font-bold">{d0(value)}</div><div className="text-muted">Est. value / yr</div></div>
      </div>
    </div>
  );
}

function Verdict({ worth }: { worth: Worth }) {
  return (
    <div className="rounded-xl bg-surface-2 px-3 py-2.5 text-[13.5px]">
      <div className="text-[12px] text-muted">Are you getting your money&apos;s worth?</div>
      <p className="mt-0.5"><strong className={TONE[worth.tone]}>{worth.answer}</strong> {worth.line}</p>
    </div>
  );
}

function Tile({ c }: { c: TrackerCard }) {
  const behind = c.feeCents > 0 && c.redeemedCents < c.feeCents;
  return (
    <li className="card flex flex-col gap-3 p-5">
      <div className="flex items-center gap-3">
        <Link href={`/wallet/${c.cardId}`} className="w-[84px] shrink-0"><CardArt id={c.catalogCardId} name={c.name} issuer={c.issuerName} last4={c.last4} size="fluid" /></Link>
        <div className="min-w-0">
          {c.autoTracked && <div className="mb-0.5 inline-flex items-center gap-1 text-[11.5px] font-semibold text-accent"><span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden /> Auto-tracked</div>}
          <div className="truncate font-semibold">{c.name}</div>
          <div className="text-[12.5px] text-muted">{c.feeCents ? `${d0(c.feeCents)} annual fee${c.renewsKnown ? "" : " · renewal date not set"}` : "No annual fee"}</div>
        </div>
      </div>
      <WorthBar redeemed={c.redeemedCents} fee={c.feeCents} value={c.estValueCents} label={c.name} />
      <Verdict worth={c.worth} />
      <a href={`#card-${c.cardId}`} className={`btn btn-sm mt-auto ${behind ? "btn-primary" : "btn-secondary"}`}>Manage benefits <ArrowRight className="h-3.5 w-3.5" /></a>
    </li>
  );
}

/** Benefits tracker: are your cards' credits covering their fees? */
export function BenefitTrackerSection({ t }: { t: BenefitTracker }) {
  const withCredits = t.cards.filter((c) => c.hasCredits || c.feeCents > 0);
  const basic = t.cards.filter((c) => !c.hasCredits && c.feeCents === 0);
  if (!t.cards.length) return null;
  return (
    <section aria-labelledby="tracker" className="mb-6 space-y-4">
      <div className="card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="tracker" className="display text-lg font-bold">Benefits tracker</h2><span className="text-[12.5px] text-muted">Redeemed in the last 12 months · value of credits per year</span></div>
        <div className="mt-3"><WorthBar redeemed={t.total.redeemedCents} fee={t.total.feeCents} value={t.total.estValueCents} label="All cards" /></div>
        <div className="mt-3 rounded-xl bg-surface-2 px-3 py-2.5 text-[13.5px]">
          <div className="text-[12px] text-muted">Are you getting your money&apos;s worth?</div>
          <p className="mt-0.5"><strong className={TONE[t.total.tone]}>{t.total.line.split(".")[0]}.</strong>{t.total.line.slice(t.total.line.indexOf(".") + 1)}</p>
        </div>
      </div>
      {withCredits.length > 0 && <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{withCredits.map((c) => <Tile key={c.cardId} c={c} />)}</ul>}
      {basic.length > 0 && (
        <p className="text-[13px] text-muted">Basic benefits only, no annual fee: {basic.map((c, i) => <span key={c.cardId}>{i ? ", " : ""}<Link className="link" href={`/wallet/${c.cardId}`}>{c.name}</Link></span>)}.</p>
      )}
    </section>
  );
}
