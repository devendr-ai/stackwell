import Link from "next/link";
import { CardArt } from "@/components/card-art";
import { Badge, Empty, Notice, VerifyBadge } from "@/components/ui";
import { CategoryIcon } from "@/components/visuals";
import type { WalletItem } from "@/services/wallet";
import { CATEGORIES, categoryLabel } from "@/domain/categories";
import { today } from "@/domain/dates";
import type { CardEvaluation, Recommendation } from "@/domain/engine";
import { findMerchant, type Merchant } from "@/domain/merchants";
import { rate } from "@/lib/describe";
import { money, pct } from "@/lib/format";
import { recommendFor } from "@/services/wallet";

export interface RecQuery { merchant?: string; host?: string; category?: string; amount?: string; portal?: string }

export interface ParsedQuery { merchant: Merchant | undefined; merchantText: string; category: string; categoryGuessed: boolean; guessNote?: string | null; amountCents: number; viaPortal: boolean; hasQuery: boolean }

export function parseQuery(q: RecQuery): ParsedQuery {
  const merchantText = (q.merchant || q.host || "").trim().slice(0, 80);
  const merchant = merchantText ? findMerchant(merchantText) : undefined;
  const explicit = CATEGORIES.some((c) => c.id === q.category) ? q.category! : "";
  const amount = Number(String(q.amount ?? "").replace(/[$,\s]/g, ""));
  return {
    merchant, merchantText, category: explicit || merchant?.category || "other", categoryGuessed: !explicit && !merchant && !!merchantText,
    amountCents: Number.isFinite(amount) && amount > 0 && amount <= 1_000_000 ? Math.round(amount * 100) : 10000, viaPortal: q.portal === "on" || q.portal === "1", hasQuery: !!merchantText || !!explicit,
  };
}

export async function runRecommendation(userId: string, p: ParsedQuery) {
  return recommendFor(userId, { amountCents: p.amountCents, category: p.category, merchantId: p.merchant?.id ?? null, merchantName: p.merchant?.name ?? (p.merchantText || null), date: today(), viaPortal: p.viaPortal });
}

function Calc({ e, amountCents }: { e: CardEvaluation; amountCents: number }) {
  const cash = e.programKind === "cash";
  return (
    <div className="space-y-2 text-[13px]">
      <table className="w-full">
        <tbody>
          {e.segments.map((s, i) => (
            <tr key={i}><td className="py-0.5 pr-3 text-muted">{money(s.amountCents)} × {rate(s.multiplier, e.programKind)} <span className="text-ink">({s.reason})</span></td><td className="num text-right">{cash ? money((s.amountCents / 100) * s.multiplier) : `${Math.round((s.amountCents / 100) * s.multiplier).toLocaleString("en-US")} ${e.unitLabel}`}</td></tr>
          ))}
          {!cash && <tr><td className="py-0.5 pr-3 text-muted">{Math.round(e.points).toLocaleString("en-US")} {e.unitLabel} × {e.cpp}¢ each <Link href="/settings#valuations" className="link">change</Link></td><td className="num text-right">{money(e.rewardValueCents)}</td></tr>}
          {e.offer && <tr><td className="py-0.5 pr-3 text-muted">Activated {e.offer.merchantName} offer: {e.offer.description}</td><td className="num text-right">+{money(e.offer.valueCents)}</td></tr>}
          <tr className="border-t border-line font-medium"><td className="py-1 pr-3">Estimated value on {money(amountCents)}</td><td className="num text-right">{money(e.totalValueCents)} ({pct(e.effectiveRatePct)})</td></tr>
        </tbody>
      </table>
      {e.preferenceBoosted && <p className="text-muted">Ranked higher because it matches your reward preference. The value shown is not adjusted.</p>}
      {e.pendingOffers.map((o) => <p key={o.id} className="text-warn">Not counted: {o.reason}. Worth up to {money(o.valueCents)}. <Link href="/offers" className="underline">Open offers</Link></p>)}
      {e.unresolved.map((u, i) => <p key={i} className="text-warn">Not counted: {u}.</p>)}
      {e.exclusions.map((x, i) => <p key={i} className="text-muted">{x}</p>)}
      {e.assumptions.map((a, i) => <p key={i} className="text-muted">{a}</p>)}
    </div>
  );
}

export function RecommendationView({ result, parsed, compact, wallet = [] }: { result: Recommendation; parsed: ParsedQuery; compact?: boolean; wallet?: WalletItem[] }) {
  const { best, ranked } = result;
  const art = (cardId: string, size: "sm" | "md" | "lg" | "fluid") => { const w = wallet.find((x) => x.uc.id === cardId); return w ? <CardArt id={w.uc.catalogCardId} name={w.card.name} issuer={w.card.issuerName} network={w.card.network} last4={w.uc.last4} size={size} /> : null; };
  if (!best) return <Empty title="No active cards" action={<Link href="/wallet/add" className="btn btn-primary">Add a card</Link>}>Add a card, or mark one active, to get a recommendation.</Empty>;
  const where = parsed.merchant?.name ?? (parsed.merchantText || categoryLabel(parsed.category));
  const card = (e: (typeof ranked)[number], i: number) => {
    const w = wallet.find((x) => x.uc.id === e.cardId);
    const m = e.segments[0]?.multiplier ?? 0;
    return (
      <li key={e.cardId} className={`card overflow-hidden ${i === 0 ? "ring-2 ring-accent/40" : ""}`}>
        <div className="flex items-center gap-4 p-4">
          <div className="w-[104px] shrink-0 sm:w-[132px]">{art(e.cardId, "fluid")}</div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[12.5px] text-muted"><span className="truncate">{e.appliedRuleLabel}</span>{i === 0 && <span className="shrink-0 rounded-full bg-good-soft px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-good">Best</span>}</div>
            <div className="display truncate text-lg font-bold leading-tight sm:text-xl">{e.cardName}</div>
            {w?.uc.last4 && <div className="num text-[13px] text-muted">{w.uc.last4}</div>}
          </div>
        </div>
        <details className="group border-t border-line bg-surface-2/60">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
            <dl className="grid flex-1 grid-cols-3 gap-2">
              <div><dt className="text-[12px] font-medium text-muted">Rate</dt><dd className="num text-lg font-semibold">{e.programKind === "cash" ? `${m}%` : `${m}x`}</dd></div>
              <div><dt className="text-[12px] font-medium text-muted">{e.programKind === "cash" ? "Value" : "Point value"}</dt><dd className="num text-lg font-semibold">{e.programKind === "cash" ? "cash" : `${e.cpp}¢`}</dd></div>
              <div><dt className="text-[12px] font-medium text-muted">Back</dt><dd className="num text-lg font-bold text-good">{pct(e.effectiveRatePct)}</dd></div>
            </dl>
            <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line text-[12px] font-bold text-muted group-open:bg-accent-soft group-open:text-accent">i</span>
            <span className="sr-only">Show how this was calculated</span>
          </summary>
          <div className="px-4 pb-4 text-sm">
            <p className="mb-2 text-muted">{money(e.totalValueCents)} back on {money(parsed.amountCents)}.</p>
            <Calc e={e} amountCents={parsed.amountCents} />
            {e.unresolved.length > 0 && <div className="mt-2"><Badge tone="warn">Has uncounted bonus</Badge></div>}
          </div>
        </details>
      </li>
    );
  };
  return (
    <div className="space-y-4">
      {parsed.guessNote && <Notice tone="info">{parsed.guessNote}</Notice>}
      {parsed.categoryGuessed && <Notice tone="warn">We do not recognize “{parsed.merchantText}”, so this uses the <strong>Everything else</strong> category. Pick a category for a better answer.</Notice>}
      <div className="flex items-center gap-3">
        <CategoryIcon id={parsed.category} size="lg" />
        <div className="min-w-0"><div className="text-[12px] font-bold uppercase tracking-wider text-muted">Best card for</div><h2 className="display truncate text-2xl font-bold">{where}</h2></div>
      </div>
      <p className="text-[14.5px] text-muted">{result.summary}</p>
      <div className="flex flex-wrap gap-2">{best.dataQuality !== "verified" && <VerifyBadge verification={best.dataQuality} />}{best.offer && <Badge tone="good">Includes offer</Badge>}</div>
      <ol className="space-y-3">{ranked.slice(0, compact ? 3 : ranked.length).map(card)}</ol>
      <details className="card px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">Assumptions behind every recommendation</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">{result.assumptions.map((a) => <li key={a}>{a}</li>)}<li>Inactive cards are left out. Offers must be marked activated to count.</li></ul>
      </details>
    </div>
  );
}

export function RecommendForm({ parsed, action, compact }: { parsed: ParsedQuery; action: string; compact?: boolean }) {
  return (
    <form action={action} className={`grid gap-3 ${compact ? "" : "sm:grid-cols-[2fr_2fr_1fr_auto]"} items-end`}>
      <label className="block"><span className="label">Merchant or website</span><input name="merchant" defaultValue={parsed.merchantText} className="input" placeholder="e.g. Amazon, delta.com" list="merchants" autoComplete="off" /></label>
      <label className="block"><span className="label">Category</span>
        <select name="category" className="input" defaultValue={parsed.hasQuery && !parsed.merchant ? parsed.category : ""}>
          <option value="">{parsed.merchant ? `Auto: ${categoryLabel(parsed.merchant.category)}` : "Auto from merchant"}</option>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </label>
      <label className="block"><span className="label">Amount ($)</span><input name="amount" defaultValue={(parsed.amountCents / 100).toString()} className="input" inputMode="decimal" /></label>
      <button className="btn btn-primary">Check</button>
      <label className={`flex items-center gap-2 text-sm ${compact ? "" : "sm:col-span-4"}`}><input type="checkbox" name="portal" defaultChecked={parsed.viaPortal} /> Booking travel through the card issuer&apos;s own travel portal</label>
    </form>
  );
}
