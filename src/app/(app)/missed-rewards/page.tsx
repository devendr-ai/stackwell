import { CircleSlash, ReceiptText, ShoppingBag, Target, TrendingDown } from "lucide-react";
import { Empty, PageHeader, Panel, Stat, Tabs } from "@/components/ui";
import { MerchantAvatar } from "@/components/visuals";
import type { ExcludeReason, MissedItem } from "@/domain/insights";
import { dateShort, money } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { PERIODS, periodRange, type PeriodKey } from "@/services/analytics";
import { MIN_PURCHASES, missedRewards } from "@/services/insights";

export const metadata = { title: "Missed rewards" };

const REASON: Record<ExcludeReason, string> = { card_fee: "Card fees and interest", refunded: "Refunded or cancelled", issuer_portal: "Booked in the card's own travel portal" };

/** The saving, with a hover/focus card that shows every option and the math behind it. */
function SavingWithBreakdown({ m, names }: { m: MissedItem; names: Map<string, string> }) {
  const tipId = `tip-${m.txnId}`;
  const name = (id: string, fallback: string) => names.get(id) ?? fallback;
  return (
    <span className="group relative shrink-0">
      <button type="button" aria-describedby={tipId} className="num cursor-help rounded-lg px-2 py-1 font-semibold text-danger underline decoration-dotted underline-offset-4 hover:bg-danger-soft focus-visible:bg-danger-soft">
        −{money(m.missedCents)}
      </button>
      <span id={tipId} role="tooltip" className="invisible absolute right-0 top-full z-30 mt-2 w-[min(22rem,80vw)] rounded-2xl border border-line bg-surface p-4 text-left text-[13px] opacity-0 shadow-[0_20px_50px_-15px_rgb(60_20_5/0.45)] transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted">To earn the most on {money(m.amountCents)}</span>
        <span className="mt-2 block font-semibold text-good">Use {name(m.bestCardId, m.bestCardName)}</span>
        <span className="block text-muted">{m.bestWhy}</span>
        <span className="mt-3 block border-t border-line pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">All your cards that day</span>
        <span className="mt-1 block space-y-1">
          {m.options.map((o) => (
            <span key={o.cardId} className="flex items-start gap-2">
              <span className="min-w-0 flex-1"><span className={`block truncate ${o.cardId === m.bestCardId ? "font-semibold" : ""}`}>{name(o.cardId, o.cardName)}{o.cardId === m.usedCardId ? <span className="ml-1 rounded bg-surface-2 px-1 text-[11px] text-muted">used</span> : null}</span><span className="block truncate text-[12px] text-muted">{o.why}</span></span>
              <span className="num shrink-0 font-medium">{money(o.valueCents)}</span>
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

export default async function MissedRewardsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const key = (Object.keys(PERIODS).includes(sp.period ?? "") ? sp.period : "30d") as PeriodKey;
  const { from, to } = periodRange(key);
  const { result, excluded, cardNames, enough, syncedCount } = await missedRewards(user.id, from, to);
  const missedTotal = result.missed.reduce((s, m) => s + m.missedCents, 0);
  const groups = (Object.keys(REASON) as ExcludeReason[]).map((r) => ({ r, items: excluded.filter((e) => e.reason === r) })).filter((g) => g.items.length);

  return (
    <>
      <PageHeader icon={<TrendingDown />} title="Missed rewards" sub="Purchases where another card in your wallet would have earned more. Hover or tap an amount to see which card to use and why." />
      <Tabs current={key} items={Object.entries(PERIODS).map(([k, label]) => ({ key: k, label, href: `/missed-rewards?period=${k}` }))} />

      {!enough ? (
        <div className="mt-6"><Empty art="analytics" title="Not enough purchases to review">
          Stackwell needs at least {MIN_PURCHASES} purchases in this period. {syncedCount ? "Try a longer period." : "Connect a bank under Accounts so purchases come in automatically."}
        </Empty></div>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Stat icon={<TrendingDown className="h-4 w-4" />} label="Missed" value={money(missedTotal)} tone={missedTotal > 0 ? "danger" : "good"} sub={`on ${result.missed.length} purchase${result.missed.length === 1 ? "" : "s"}`} />
            <Stat icon={<Target className="h-4 w-4" />} label="Reward capture" value={result.capturePct == null ? "—" : `${result.capturePct.toFixed(0)}%`} sub={`${money(result.earnedCents)} of ${money(result.possibleCents)} possible`} />
            <Stat icon={<ShoppingBag className="h-4 w-4" />} label="Purchases reviewed" value={result.pricedCount} sub="net of refunds" />
            <Stat icon={<CircleSlash className="h-4 w-4" />} label="Not counted" value={excluded.length} sub="fees, refunds, portal bookings" />
          </div>

          <Panel className="mt-6" title={`Missed rewards, ${PERIODS[key].toLowerCase()}`} sub="Largest first. Card rewards only; offers and spending caps are not counted.">
            {result.missed.length === 0 ? <p className="text-sm text-good">You used your best card on every purchase in this period.</p> : (
              <ul className="divide-y divide-line">{result.missed.map((m) => (
                <li key={m.txnId} className="flex items-center gap-3 py-3">
                  <MerchantAvatar name={m.merchant} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{m.merchant} <span className="num font-normal text-muted">· {money(m.amountCents)}</span></div>
                    <div className="truncate text-[13px] text-muted">
                      {dateShort(m.postedOn)} · Used {cardNames.get(m.usedCardId) ?? m.usedCardName} ({money(m.earnedCents)}) · <span className="text-ink/80">{cardNames.get(m.bestCardId) ?? m.bestCardName} would earn {money(m.bestCents)}</span>
                      {m.refundedCents > 0 && <span> · net of {money(m.refundedCents)} refund</span>}
                    </div>
                  </div>
                  <SavingWithBreakdown m={m} names={cardNames} />
                </li>))}
              </ul>
            )}
          </Panel>

          {groups.length > 0 && (
            <Panel className="mt-6" title={<span className="flex items-center gap-2"><ReceiptText className="h-4 w-4 text-muted" /> Not counted</span>} sub="Charges that are not a choice between cards.">
              <div className="space-y-5">{groups.map(({ r, items }) => (
                <section key={r}>
                  <h3 className="text-sm font-semibold">{REASON[r]} <span className="font-normal text-muted">· {items.length}</span></h3>
                  <ul className="mt-1.5 space-y-1 text-[13px]">{items.slice(0, 15).map((e) => (
                    <li key={e.txnId} className="flex items-baseline gap-2"><span className="w-14 shrink-0 text-muted">{dateShort(e.postedOn)}</span><span className="min-w-0 flex-1 truncate">{e.merchant} <span className="text-muted">· {cardNames.get(e.cardId) ?? ""}</span></span><span className="num text-muted">{money(e.amountCents)}</span></li>
                  ))}</ul>
                  {items.length > 15 && <p className="mt-1 text-[12px] text-muted">and {items.length - 15} more</p>}
                  <p className="mt-1 text-[12px] text-muted">{items[0].detail}.</p>
                </section>
              ))}</div>
            </Panel>
          )}

          <p className="mt-6 text-[12.5px] text-muted">How this works: each purchase is priced on the card you used and on every card you held that day, at your point valuations. Refunds and reversals are subtracted from the matching purchase on the same card (same merchant, within 120 days); a purchase refunded in full is not counted. Card fees and interest earn nothing on any card. Bookings in a card&apos;s own travel portal (for example American Express Travel or Fine Hotels + Resorts) are priced at that card&apos;s portal rate and not compared, since those rates and benefits need that card.</p>
        </>
      )}
    </>
  );
}
