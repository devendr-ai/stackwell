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

export interface ParsedQuery { merchant: Merchant | undefined; merchantText: string; category: string; categoryGuessed: boolean; amountCents: number; viaPortal: boolean; hasQuery: boolean }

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
  const art = (cardId: string, size: "sm" | "md" | "lg") => { const w = wallet.find((x) => x.uc.id === cardId); return w ? <CardArt id={w.uc.catalogCardId} name={w.card.name} issuer={w.card.issuerName} network={w.card.network} last4={w.uc.last4} size={size} /> : null; };
  if (!best) return <Empty title="No active cards" action={<Link href="/wallet/add" className="btn btn-primary">Add a card</Link>}>Add a card, or mark one active, to get a recommendation.</Empty>;
  const where = parsed.merchant?.name ?? (parsed.merchantText || categoryLabel(parsed.category));
  return (
    <div className="space-y-4">
      {parsed.categoryGuessed && <Notice tone="warn">We do not recognize “{parsed.merchantText}”, so this uses the <strong>Everything else</strong> category. Pick a category for a better answer.</Notice>}
      <section aria-label="Best card" className="card overflow-hidden">
        <div className="hero flex flex-wrap items-center gap-5 p-5 sm:p-6">
          {!compact && art(best.cardId, "lg")}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-white/70"><CategoryIcon id={parsed.category} size="sm" /> Best card for {where}</div>
            <h2 className="mt-1 text-2xl font-bold sm:text-3xl">{best.cardName}</h2>
            <div className="text-sm text-white/70">{best.issuerName} · {categoryLabel(parsed.category)}{parsed.viaPortal ? " · via issuer portal" : ""}</div>
          </div>
          <div className="text-right"><div className="num text-4xl font-bold text-[#7ff0cf]">{money(best.totalValueCents)}</div><div className="text-sm text-white/70">{pct(best.effectiveRatePct)} back on {money(parsed.amountCents)}</div></div>
        </div>
        <div className="p-5">
        <p className="text-[15px]">{result.summary}</p>
        <div className="mt-2 flex flex-wrap gap-2">{best.dataQuality !== "verified" && <VerifyBadge verification={best.dataQuality} />}{best.offer && <Badge tone="good">Includes offer</Badge>}{best.unresolved.length > 0 && <Badge tone="warn">Has uncounted bonus</Badge>}</div>
        <details className="mt-3" open={!compact}><summary className="link cursor-pointer text-sm">How this was calculated</summary><div className="mt-2"><Calc e={best} amountCents={parsed.amountCents} /></div></details>
        </div>
      </section>

      {ranked.length > 1 && (
        <section aria-label="Other cards" className="card">
          <h2 className="border-b border-line px-4 py-3 font-semibold">Your other cards</h2>
          <ul className="divide-y divide-line">
            {ranked.slice(1).map((e, i) => (
              <li key={e.cardId} className="px-4 py-3">
                <details>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-3"><span className="num w-4 text-muted">{i + 2}</span>{art(e.cardId, "sm")}<span className="min-w-0"><span className="font-medium">{e.cardName}</span> <span className="text-[13px] text-muted">{rate(e.segments[0]?.multiplier ?? 0, e.programKind)} · {e.appliedRuleLabel}</span>{e.unresolved.length > 0 && <span className="ml-2"><Badge tone="warn">Uncounted bonus</Badge></span>}</span></span>
                    <span className="num shrink-0 font-semibold">{money(e.totalValueCents)} <span className="text-[13px] font-normal text-muted">{pct(e.effectiveRatePct)}</span></span>
                  </summary>
                  <div className="mt-2 rounded-lg bg-surface-2 p-3"><Calc e={e} amountCents={parsed.amountCents} /></div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}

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
