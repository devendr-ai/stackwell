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
export interface InsightTxn {
  id: string; cardId: string; postedOn: string; merchant: string; merchantId: string | null; category: string; amountCents: number;
  /** Set by prepareTxns: the issuer whose own travel portal or hotel program this was booked through. */
  portalIssuer?: IssuerKey | null;
  /** Set by prepareTxns: refunds already netted out of amountCents. */
  refundedCents?: number;
  /** Amount before refunds. */
  originalCents?: number;
}

export type IssuerKey = "amex" | "chase" | "capital_one" | "citi";
export interface CardOption { cardId: string; cardName: string; valueCents: number; why: string }

export interface MissedItem {
  txnId: string; postedOn: string; merchant: string; merchantId: string | null; category: string; amountCents: number;
  usedCardId: string; usedCardName: string; earnedCents: number; usedWhy: string;
  bestCardId: string; bestCardName: string; bestCents: number; bestWhy: string; missedCents: number;
  /** Every card held that day, best first. */
  options: CardOption[];
  refundedCents: number;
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

export function issuerKey(issuerName: string): IssuerKey | null {
  const n = issuerName.toLowerCase();
  if (n.includes("american express") || n.includes("amex")) return "amex";
  if (n.includes("chase")) return "chase";
  if (n.includes("capital one")) return "capital_one";
  if (n.startsWith("citi")) return "citi";
  return null;
}

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
function why(e: ReturnType<typeof evaluateCard>): string {
  const m = e.segments[0]?.multiplier ?? 0;
  const earn = e.programKind === "cash" ? `${m}% cash back` : `${m}x ${e.unitLabel} × ${e.cpp}¢`;
  return `${earn} on ${e.appliedRuleLabel} = ${money(e.rewardValueCents)}`;
}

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
    const base = { amountCents: t.amountCents, category: t.category, merchantId: t.merchantId, merchantName: t.merchant, date: t.postedOn };
    // A booking in an issuer's own portal earns that issuer's portal rate, and only that issuer's cards can.
    const evalFor = (c: EngineCard) => evaluateCard(c, { ...base, viaPortal: !!t.portalIssuer && issuerKey(c.issuerName) === t.portalIssuer }, [], VALUE_ONLY);
    const usedEval = evalFor(used);
    priced++;
    earned += usedEval.rewardValueCents;
    if (t.portalIssuer && issuerKey(used.issuerName) === t.portalIssuer) { possible += usedEval.rewardValueCents; continue; }
    const options: CardOption[] = [{ cardId: used.id, cardName: used.name, valueCents: usedEval.rewardValueCents, why: why(usedEval) }];
    for (const c of byId.values()) {
      if (c.id === used.id || !heldOn(c.id, t.postedOn)) continue;
      const e = evalFor(c);
      options.push({ cardId: c.id, cardName: c.name, valueCents: e.rewardValueCents, why: why(e) });
    }
    options.sort((x, y) => y.valueCents - x.valueCents);
    const best = options[0];
    possible += best.valueCents;
    const gap = best.valueCents - usedEval.rewardValueCents;
    if (gap >= minMissed) {
      missed.push({
        txnId: t.id, postedOn: t.postedOn, merchant: t.merchant, merchantId: t.merchantId, category: t.category, amountCents: t.amountCents,
        usedCardId: used.id, usedCardName: used.name, earnedCents: usedEval.rewardValueCents, usedWhy: why(usedEval),
        bestCardId: best.cardId, bestCardName: best.cardName, bestCents: best.valueCents, bestWhy: best.why, missedCents: gap,
        options, refundedCents: t.refundedCents ?? 0,
      });
    }
  }
  missed.sort((a, b) => b.missedCents - a.missedCents || b.postedOn.localeCompare(a.postedOn));
  return { earnedCents: earned, possibleCents: possible, capturePct: possible > 0 ? (earned / possible) * 100 : null, missed, pricedCount: priced };
}

/* ------------------------- what counts as a purchase ------------------------- */

export type ExcludeReason = "card_fee" | "refunded" | "issuer_portal";
export interface ExcludedTxn { txnId: string; postedOn: string; merchant: string; amountCents: number; cardId: string; reason: ExcludeReason; detail: string }

/** Charges from the card itself (fees, interest). No card earns rewards on them, so they are never a missed opportunity. */
const CARD_FEE = /\b(annual|membership|renewal)\b[^\n]*\bfee\b|\bfee\b[^\n]*\b(annual|membership|renewal)\b|\binterest\b|finance charge|late (payment )?fee|foreign (transaction )?fee|cash advance|balance transfer|returned payment|over ?limit fee|plan fee|pay over time fee/i;
const PORTALS: [IssuerKey, RegExp, string][] = [
  ["amex", /amex ?travel|amextravel|american express travel|fine hotels|hotel collection|platinum stays?|amex fhr|amex thc/i, "American Express Travel"],
  ["chase", /chase travel|ultimate rewards travel|cl \*chase|chase ?travel ?center/i, "Chase Travel"],
  ["capital_one", /capital ?one travel|c1 travel|capitalone ?travel/i, "Capital One Travel"],
  ["citi", /citi ?travel|thankyou travel/i, "Citi Travel"],
];
export const isCardFee = (merchant: string) => CARD_FEE.test(merchant);
export function portalOf(merchant: string): { issuer: IssuerKey; name: string } | null {
  const hit = PORTALS.find(([, re]) => re.test(merchant));
  return hit ? { issuer: hit[0], name: hit[2] } : null;
}
const norm = (m: string) => m.toLowerCase().replace(/^(sq|tst|sp|pp|paypal)\s*\*\s*/, "").replace(/[^a-z0-9]/g, "");
const sameMerchant = (a: string, b: string) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.startsWith(y.slice(0, 10)) || y.startsWith(x.slice(0, 10))); };

/**
 * Turns raw card activity into purchases worth reviewing:
 *  - card fees and interest are set aside (no card would earn on them)
 *  - refunds and reversals (negative amounts) are netted against the matching purchase on the same card
 *    (same merchant, on or before the refund, within 120 days; an exact amount match wins). A fully refunded
 *    or cancelled purchase is set aside; a partly refunded one is reviewed at its net amount
 *  - other credits and payments are ignored
 *  - bookings in an issuer's own portal are tagged so only that issuer's cards earn the portal rate
 */
export function prepareTxns(txns: InsightTxn[], cards: Pick<EngineCard, "id" | "issuerName">[]): { purchases: InsightTxn[]; excluded: ExcludedTxn[] } {
  const excluded: ExcludedTxn[] = [];
  const issuerOf = new Map(cards.map((c) => [c.id, issuerKey(c.issuerName)]));
  const buys = txns.filter((t) => t.amountCents > 0 && !isCardFee(t.merchant)).map((t) => ({ ...t, originalCents: t.amountCents, refundedCents: 0 }));
  for (const t of txns) if (t.amountCents > 0 && isCardFee(t.merchant)) excluded.push({ txnId: t.id, postedOn: t.postedOn, merchant: t.merchant, amountCents: t.amountCents, cardId: t.cardId, reason: "card_fee", detail: "Card fee or interest: no card earns rewards on it" });

  const refunds = txns.filter((t) => t.amountCents < 0 && !isCardFee(t.merchant)).sort((a, b) => a.postedOn.localeCompare(b.postedOn));
  for (const r of refunds) {
    const owed = -r.amountCents;
    const candidates = buys.filter((b) => b.cardId === r.cardId && b.amountCents > 0 && b.postedOn <= r.postedOn && daysApart(b.postedOn, r.postedOn) <= 120 && sameMerchant(b.merchant, r.merchant));
    const match = candidates.find((b) => b.amountCents === owed) ?? candidates.filter((b) => b.amountCents >= owed).sort((a, b) => b.postedOn.localeCompare(a.postedOn))[0];
    if (!match) continue;
    match.amountCents -= owed;
    match.refundedCents += owed;
  }
  const purchases: InsightTxn[] = [];
  for (const b of buys) {
    if (b.amountCents <= 0) { excluded.push({ txnId: b.id, postedOn: b.postedOn, merchant: b.merchant, amountCents: b.originalCents, cardId: b.cardId, reason: "refunded", detail: "Refunded or cancelled in full" }); continue; }
    const portal = portalOf(b.merchant);
    if (portal && issuerOf.get(b.cardId) === portal.issuer) excluded.push({ txnId: b.id, postedOn: b.postedOn, merchant: b.merchant, amountCents: b.amountCents, cardId: b.cardId, reason: "issuer_portal", detail: `Booked through ${portal.name}: its rates and benefits need that issuer's card` });
    // Banks often code portal hotel bookings as general travel; hotel programs are hotels.
    const category = portal && /fine hotels|hotel/i.test(b.merchant) && (b.category === "travel" || b.category === "other") ? "hotels" : b.category;
    purchases.push({ ...b, category, portalIssuer: portal?.issuer ?? null });
  }
  return { purchases, excluded };
}

function daysApart(a: string, b: string) { return Math.abs(Date.parse(b) - Date.parse(a)) / 86400000; }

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

/* --------------------------- per-transaction pricing --------------------------- */

export interface PricedTxn {
  earnedCents: number;
  /** Points or miles earned; null for cash-back cards. */
  points: number | null;
  unitLabel: string;
  ratePct: number;
  /** A better card held that day, when it beats the used card by at least 25¢. */
  better: { cardId: string; cardName: string; valueCents: number; why: string } | null;
}

/** Prices each purchase on the card used and, unless `skipBetter`, finds a better card held that day. */
export function pricePurchases(
  cards: EngineCard[],
  purchases: InsightTxn[],
  opts: { heldOn?: (cardId: string, date: string) => boolean; skipBetter?: boolean; minGapCents?: number } = {},
): Map<string, PricedTxn> {
  const heldOn = opts.heldOn ?? ((id: string) => cards.find((c) => c.id === id)?.active ?? false);
  const byId = new Map(cards.map((c) => [c.id, { ...c, capSpentCents: {} }]));
  const out = new Map<string, PricedTxn>();
  for (const t of purchases) {
    const used = byId.get(t.cardId);
    if (!used || t.amountCents <= 0) continue;
    const base = { amountCents: t.amountCents, category: t.category, merchantId: t.merchantId, merchantName: t.merchant, date: t.postedOn };
    const evalFor = (c: EngineCard) => evaluateCard(c, { ...base, viaPortal: !!t.portalIssuer && issuerKey(c.issuerName) === t.portalIssuer }, [], VALUE_ONLY);
    const u = evalFor(used);
    let better: PricedTxn["better"] = null;
    const locked = !!t.portalIssuer && issuerKey(used.issuerName) === t.portalIssuer;
    if (!opts.skipBetter && !locked) {
      for (const c of byId.values()) {
        if (c.id === used.id || !heldOn(c.id, t.postedOn)) continue;
        const e = evalFor(c);
        if (e.rewardValueCents - u.rewardValueCents >= (opts.minGapCents ?? 25) && (!better || e.rewardValueCents > better.valueCents)) better = { cardId: c.id, cardName: c.name, valueCents: e.rewardValueCents, why: why(e) };
      }
    }
    out.set(t.id, { earnedCents: u.rewardValueCents, points: u.programKind === "cash" ? null : Math.round(u.points), unitLabel: u.unitLabel, ratePct: u.effectiveRatePct, better });
  }
  return out;
}
