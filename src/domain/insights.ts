import { evaluateCard, type EngineCard, type Preference } from "./engine";

/**
 * Reward capture: how much of the reward value that was available in the user's own wallet they actually earned.
 * For each purchase on file:
 *   earned   = value of the card that was used
 *   possible = value of the best card the user held on that date
 *   missed   = possible − earned
 * Values are card rewards only (no offers: we cannot know which were redeemed), and caps are not re-applied to
 * history, the same simplification the analytics page uses. Pure value is compared; reward preferences do not apply.
 */
export interface InsightTxn { id: string; cardId: string; postedOn: string; merchant: string; merchantId: string | null; category: string; amountCents: number }

export interface MissedItem {
  txnId: string; postedOn: string; merchant: string; merchantId: string | null; category: string; amountCents: number;
  usedCardId: string; usedCardName: string; earnedCents: number;
  bestCardId: string; bestCardName: string; bestCents: number; missedCents: number;
}

export interface CaptureResult {
  earnedCents: number;
  possibleCents: number;
  /** null when there is nothing to compare (no priced purchases). */
  capturePct: number | null;
  /** Purchases where a better card was held, largest miss first. */
  missed: MissedItem[];
  /** Purchases that were priced (positive amount, card known). */
  pricedCount: number;
}

const VALUE_ONLY: Preference = { mode: "max_value", boostPct: 0 };

export function rewardCapture(
  cards: EngineCard[],
  txns: InsightTxn[],
  opts: { heldOn?: (cardId: string, date: string) => boolean; minMissedCents?: number } = {},
): CaptureResult {
  const heldOn = opts.heldOn ?? ((id: string) => cards.find((c) => c.id === id)?.active ?? false);
  const minMissed = opts.minMissedCents ?? 25;
  const byId = new Map(cards.map((c) => [c.id, { ...c, capSpentCents: {} }]));
  let earned = 0;
  let possible = 0;
  let priced = 0;
  const missed: MissedItem[] = [];
  for (const t of txns) {
    const used = byId.get(t.cardId);
    if (!used || t.amountCents <= 0) continue;
    const p = { amountCents: t.amountCents, category: t.category, merchantId: t.merchantId, merchantName: t.merchant, date: t.postedOn };
    const usedValue = evaluateCard(used, p, [], VALUE_ONLY).rewardValueCents;
    let best = { card: used, value: usedValue };
    for (const c of byId.values()) {
      if (c.id === used.id || !heldOn(c.id, t.postedOn)) continue;
      const v = evaluateCard(c, p, [], VALUE_ONLY).rewardValueCents;
      if (v > best.value) best = { card: c, value: v };
    }
    priced++;
    earned += usedValue;
    possible += best.value;
    const gap = best.value - usedValue;
    if (gap >= minMissed) {
      missed.push({
        txnId: t.id, postedOn: t.postedOn, merchant: t.merchant, merchantId: t.merchantId, category: t.category, amountCents: t.amountCents,
        usedCardId: used.id, usedCardName: used.name, earnedCents: usedValue, bestCardId: best.card.id, bestCardName: best.card.name, bestCents: best.value, missedCents: gap,
      });
    }
  }
  missed.sort((a, b) => b.missedCents - a.missedCents || b.postedOn.localeCompare(a.postedOn));
  return { earnedCents: earned, possibleCents: possible, capturePct: possible > 0 ? (earned / possible) * 100 : null, missed, pricedCount: priced };
}

/** Reward value earned per calendar month (YYYY-MM), oldest first, covering every month from `fromMonth` to `toMonth`. */
export function monthlyEarned(cards: EngineCard[], txns: InsightTxn[], fromMonth: string, toMonth: string): { month: string; earnedCents: number }[] {
  const byId = new Map(cards.map((c) => [c.id, { ...c, capSpentCents: {} }]));
  const sums = new Map<string, number>();
  for (const t of txns) {
    const c = byId.get(t.cardId);
    if (!c || t.amountCents <= 0) continue;
    const m = t.postedOn.slice(0, 7);
    const v = evaluateCard(c, { amountCents: t.amountCents, category: t.category, merchantId: t.merchantId, date: t.postedOn }, [], VALUE_ONLY).rewardValueCents;
    sums.set(m, (sums.get(m) ?? 0) + v);
  }
  const out: { month: string; earnedCents: number }[] = [];
  let [y, mo] = fromMonth.split("-").map(Number);
  for (let guard = 0; guard < 240; guard++) {
    const key = `${y}-${String(mo).padStart(2, "0")}`;
    out.push({ month: key, earnedCents: sums.get(key) ?? 0 });
    if (key >= toMonth) break;
    mo++;
    if (mo > 12) { mo = 1; y++; }
  }
  return out;
}
