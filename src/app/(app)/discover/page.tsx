import { Compass, ExternalLink } from "lucide-react";
import Link from "next/link";
import { CardArt } from "@/components/card-art";
import { Submit } from "@/components/client";
import { Empty, PageHeader, VerifyBadge } from "@/components/ui";
import { CATEGORIES, categoryLabel } from "@/domain/categories";
import type { Verification } from "@/domain/types";
import { dateShort, feeLabel, money0 } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { discoverCards, type DiscoveryRow } from "@/services/analytics";
import { spendingProfileAction } from "../actions";

export const metadata = { title: "Discover" };
type SP = { sort?: string; type?: string };
const SORTS = [["first", "First year"], ["ongoing", "Every year"], ["bonus", "Welcome bonuses"]] as const;
const sign = (c: number) => `${c > 0 ? "+" : c < 0 ? "−" : ""}${money0(Math.abs(c))}`;

function Row({ r, rank, sort }: { r: DiscoveryRow; rank: number; sort: string }) {
  const w = r.welcome;
  return (
    <li className="card p-4">
      <div className="flex flex-wrap items-start gap-4">
        <div className="w-[104px] shrink-0"><CardArt id={r.cardId} name={r.name} issuer={r.issuerName} size="fluid" /></div>
        <div className="order-last w-full min-w-0 sm:order-none sm:w-auto sm:flex-1">
          <div className="flex flex-wrap items-center gap-2"><span className="num text-muted">{rank}.</span><span className="display text-lg font-bold">{r.name}</span><VerifyBadge verification={r.verification as Verification} lastReviewed={r.lastReviewed} /></div>
          <div className="text-[13px] text-muted">{r.issuerName} · {r.programName} · {feeLabel(r.annualFeeCents, "long")}{r.creditsCents ? ` · up to ${money0(r.creditsCents)}/yr in credits (not counted)` : ""}</div>
          {w ? (
            <div className="mt-2 rounded-xl bg-accent-soft/60 px-3 py-2 text-[13px]">
              <span className="font-semibold">Welcome bonus: {w.unit === "cash" ? money0(w.bonus * 100) : `${w.bonus.toLocaleString("en-US")} ${w.unit}`}{w.unit !== "cash" ? ` (≈ ${money0(w.valueCents)})` : ""}</span> after {money0(w.spendCents)} in {w.months} months
              <span className="text-muted"> · public offer checked {dateShort(w.checked)} · <a href={w.source} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-0.5">issuer page <ExternalLink className="h-3 w-3" /></a></span>
            </div>
          ) : <div className="mt-2 text-[12.5px] text-muted">Welcome offer varies or isn&apos;t public; check the issuer&apos;s site.</div>}
          {r.eligibility && <p className={`mt-2 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium ${r.eligibility.tone === "ok" ? "bg-good-soft text-good" : r.eligibility.tone === "warn" ? "bg-warn-soft text-warn" : "bg-danger-soft text-danger"}`}>{r.eligibility.note}</p>}
          <div className="mt-2 text-[13px]">{r.incrementalCents > 0 ? <>Adds about <strong>{money0(r.incrementalCents)}/yr</strong> in rewards over your current cards{r.topCategories.length ? `, mostly from ${r.topCategories.map((c) => categoryLabel(c).split(" (")[0].toLowerCase()).join(", ")}` : ""}.</> : "Doesn't beat your current cards in any category you spend in."}</div>
        </div>
        <div className="ml-auto shrink-0 text-right">
          {sort === "bonus" && w ? <><div className="display num text-2xl font-bold text-accent">{money0(w.valueCents)}</div><div className="text-[12.5px] text-muted">bonus value</div></> : (
            <>
              <div className={`display num text-2xl font-bold ${(sort === "ongoing" ? r.netIncrementalCents : r.firstYearCents) > 0 ? "text-accent" : "text-muted"}`}>{sign(sort === "ongoing" ? r.netIncrementalCents : r.firstYearCents)}</div>
              <div className="text-[12.5px] text-muted">{sort === "ongoing" ? "per year" : "first year"}</div>
              {sort !== "ongoing" && <div className="num mt-1 text-[12.5px] text-muted">then {sign(r.netIncrementalCents)}/yr</div>}
            </>
          )}
          <label className="mt-2 flex items-center justify-end gap-1.5 text-[12.5px] text-muted"><input type="checkbox" name="ids" value={r.cardId} /> Compare</label>
        </div>
      </div>
    </li>
  );
}

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const sort = (SORTS.find(([k]) => k === sp.sort)?.[0] ?? "first") as string;
  const type = sp.type === "business" ? "business" : sp.type === "all" ? "all" : "personal";
  const d = await discoverCards(user.id);
  let rows = d.rows.filter((r) => type === "all" || (type === "business") === r.business);
  if (sort === "first") rows = [...rows].sort((a, b) => b.firstYearCents - a.firstYearCents);
  if (sort === "bonus") rows = rows.filter((r) => r.welcome).sort((a, b) => b.welcome!.valueCents - a.welcome!.valueCents);
  const top = rows.slice(0, 15);
  const qs = (k: string, v: string) => `/discover?${new URLSearchParams({ sort, type, [k]: v })}`;
  const pill = (on: boolean) => `rounded-full px-4 py-1.5 text-sm font-semibold ${on ? "text-white [background:linear-gradient(135deg,#f0683f,#c8401c)]" : "border border-line bg-surface text-muted hover:text-ink"}`;

  return (
    <>
      <PageHeader icon={<Compass />} title="Discover cards" sub="Cards ranked by what they'd add to your wallet: extra rewards on your own spending, plus the welcome bonus, minus the annual fee." />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-surface-2 px-3 py-1">{d.profileSource === "saved" ? "Using the spending you saved" : d.profileSource === "transactions" ? "Using your last 90 days of purchases" : "No spending on file yet"}</span>
        <span className={`rounded-full px-3 py-1 ${d.chase.over ? "bg-danger-soft text-danger" : "bg-good-soft text-good"}`}>Chase 5/24: {d.chase.count}/24{d.chase.unknown ? ` · ${d.chase.unknown} without open date` : ""}</span>
      </div>
      <nav aria-label="Sort" className="mb-2 flex flex-wrap gap-1.5">{SORTS.map(([k, l]) => <Link key={k} href={qs("sort", k)} aria-current={sort === k ? "page" : undefined} className={pill(sort === k)}>{l}</Link>)}</nav>
      <nav aria-label="Card type" className="mb-5 flex flex-wrap gap-1.5">{(["personal", "business", "all"] as const).map((k) => <Link key={k} href={qs("type", k)} aria-current={type === k ? "page" : undefined} className={`${pill(type === k)} px-3 py-1 text-[13px]`}>{k === "personal" ? "Personal" : k === "business" ? "Business" : "All"}</Link>)}</nav>

      {!d.hasProfile ? <Empty art="analytics" title="Add your spending to see recommendations">Connect a bank under Accounts so Stackwell can use your purchases, or enter your monthly spending below.</Empty> : (
        <form action="/discover/compare">
          {top.length === 0 ? <p className="text-sm text-muted">No cards match this view.</p> : <ol className="space-y-3">{top.map((r, i) => <Row key={r.cardId} r={r} rank={i + 1} sort={sort} />)}</ol>}
          <div className="mt-3 flex flex-wrap items-center gap-3"><button className="btn btn-secondary">Compare selected</button><span className="text-[13px] text-muted">Pick up to 4.</span></div>
        </form>
      )}

      <details className="card mt-6 p-4" open={!d.hasProfile}>
        <summary className="cursor-pointer font-semibold">Your monthly spending {d.profileSource === "transactions" ? "(estimated from purchases)" : ""}</summary>
        <form action={spendingProfileAction} className="mt-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CATEGORIES.filter((c) => !c.parent || ["flights", "hotels", "online_groceries"].includes(c.id)).map((c) => (
              <label key={c.id} className="block"><span className="label">{c.label}</span><input name={`spend:${c.id}`} className="input" inputMode="decimal" defaultValue={d.profile[c.id] || ""} placeholder="$ per month" /></label>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2"><Submit pendingText="Saving…">Save my spending</Submit><button name="mode" value="infer" className="btn btn-secondary" formNoValidate>Reset to my last 90 days</button></div>
        </form>
      </details>

      <ul className="mt-4 list-disc space-y-1 pl-5 text-[13px] text-muted">
        <li>No affiliate, referral, or sponsored arrangements with any issuer; nothing here is paid placement and there are no application links.</li>
        <li>Rewards use catalog rates, your point valuations, and spending caps. Rotating, choose-your-category, and portal-only bonuses are left out, so some cards are undervalued.</li>
        <li>Welcome bonuses are public offers read from issuer pages on the date shown; yours may differ. A bonus is not counted when an application rule likely blocks it.</li>
        <li>Application rules are common guidance, not the issuer&apos;s decision. This is an estimate to help you compare, not financial advice.</li>
      </ul>
    </>
  );
}
