import { Compass } from "lucide-react";
import Link from "next/link";
import { Submit } from "@/components/client";
import { Empty, Notice, PageHeader, Panel, VerifyBadge } from "@/components/ui";
import { CATEGORIES, categoryLabel } from "@/domain/categories";
import type { Verification } from "@/domain/types";
import { money0, feeLabel } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { discoverCards } from "@/services/analytics";
import { spendingProfileAction } from "../actions";

export const metadata = { title: "Discover" };

export default async function DiscoverPage() {
  const user = await requireUser();
  const d = await discoverCards(user.id);
  const top = d.rows.slice(0, 12);

  return (
    <>
      <PageHeader icon={<Compass />} title="Discover cards" sub="Cards ranked by how much they would add to your current wallet, based on your own spending." />
      <div className="mb-6"><Notice tone="info" title="No advertising or referral relationships">Stackwell has no affiliate, referral, or sponsored arrangements with any card issuer. Nothing on this page is paid placement, and there are no application links. If sponsored listings are ever added, they will appear in a separate, labeled section and will never affect this ranking.</Notice></div>

      <Panel title="Your monthly spending" sub="Used only to estimate value. Edit any time." className="mb-6">
        <form action={spendingProfileAction}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CATEGORIES.filter((c) => !c.parent || ["flights", "hotels", "online_groceries"].includes(c.id)).map((c) => (
              <label key={c.id} className="block"><span className="label">{c.label}</span><input name={`spend:${c.id}`} className="input" inputMode="decimal" defaultValue={d.profile[c.id] || ""} placeholder="$ per month" /></label>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2"><Submit pendingText="Saving…">Save and rank cards</Submit><button name="mode" value="infer" className="btn btn-secondary" formNoValidate>Estimate from my last 90 days of transactions</button></div>
        </form>
      </Panel>

      {!d.hasProfile ? <Empty art="analytics" title="Enter your spending to see recommendations">Ranking is personal: it compares each card&apos;s rates with the best rate you already have in each category.</Empty> : (
        <Panel title="Ranked for you" sub="Net gain = extra rewards beyond your current wallet − annual fee. Credits are listed but not counted in the ranking.">
          <form action="/discover/compare">
            <ul className="divide-y divide-line">
              {top.map((r, i) => (
                <li key={r.cardId} className="flex flex-wrap items-start gap-3 py-3">
                  <input type="checkbox" name="ids" value={r.cardId} aria-label={`Compare ${r.name}`} className="mt-1.5" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><span className="num text-muted">{i + 1}.</span><span className="font-semibold">{r.name}</span><VerifyBadge verification={r.verification as Verification} lastReviewed={r.lastReviewed} /></div>
                    <div className="text-[13px] text-muted">{r.issuerName} · {r.programName} · {feeLabel(r.annualFeeCents, "long")}{r.creditsCents ? ` · up to ${money0(r.creditsCents)}/yr in credits (not counted)` : ""}</div>
                    <div className="mt-1 text-[13px]">{r.incrementalCents > 0 ? <>Adds about <strong>{money0(r.incrementalCents)}/yr</strong> in rewards over your current cards{r.topCategories.length ? `, mostly from ${r.topCategories.map((c) => categoryLabel(c).toLowerCase()).join(", ")}` : ""}.</> : "Does not beat your current cards in any category you spend in."}</div>
                  </div>
                  <div className="text-right"><div className={`num text-lg font-semibold ${r.netIncrementalCents > 0 ? "text-accent" : "text-muted"}`}>{r.netIncrementalCents > 0 ? "+" : ""}{money0(r.netIncrementalCents)}</div><div className="text-[12.5px] text-muted">net gain per year</div></div>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-3"><button className="btn btn-secondary">Compare selected</button><span className="text-[13px] text-muted">Pick up to 4.</span></div>
          </form>
          <ul className="mt-4 list-disc space-y-1 pl-5 text-[13px] text-muted">
            <li>Estimates use catalog earning rates, your point valuations, and annual spending caps.</li>
            <li>Rotating and choose-your-category bonuses, portal-only rates, and merchant-specific rates are left out, so some cards are undervalued.</li>
            <li>Welcome offers are not included. Approval, credit impact, and eligibility rules are up to the issuer.</li>
            <li>This is an estimate to help you compare, not financial advice.</li>
          </ul>
        </Panel>
      )}
      <p className="mt-4 text-sm"><Link className="link" href="/discover/compare">Open comparison</Link> to compare any cards side by side.</p>
    </>
  );
}
