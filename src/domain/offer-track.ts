import { normName } from "./offer-rank";

/**
 * Card-linked offer tracking from card activity:
 *  - progress: purchases at the offer's merchant, on the offer's card, since it was added (and before it ends)
 *  - redemption: an issuer offer credit (e.g. "AMEX OFFER CREDIT") on the same card, matched to the offer by
 *    merchant name in the credit description, else by the amount the offer would pay on a qualifying purchase
 */
export interface TrackOffer {
  id: string; cardId: string; merchant: string; merchantId: string | null;
  rewardKind: "percent" | "fixed_cash" | "fixed_points" | "points_per_dollar"; rewardValue: number;
  maxRewardCents: number | null; minSpendCents: number | null; expiresOn: string | null; status: string;
  /** When it was added to the card (activated); falls back to when Stackwell first saw it. */
  sinceOn: string;
}
export interface TrackTxn { id: string; cardId: string; merchant: string; merchantId: string | null; amountCents: number; postedOn: string }
export interface Progress { spentCents: number; purchases: number; pct: number | null; earnedCents: number; qualified: boolean }

const OFFER_CREDIT = /\b(amex offer|offer credit|chase offers?|citi (merchant )?offers?|capital one offers?|bankamerideals|bofa deals?|deal credit|merchant offer|offers? (statement )?credit|my wells fargo deals|wells fargo deals?|u\.?s\.? bank (deal|offer)s?|extracash)\b/i;
export const isOfferCredit = (merchant: string) => OFFER_CREDIT.test(merchant);

export function sameMerchant(offer: Pick<TrackOffer, "merchant" | "merchantId">, t: Pick<TrackTxn, "merchant" | "merchantId">): boolean {
  if (offer.merchantId && t.merchantId) return offer.merchantId === t.merchantId;
  const a = normName(offer.merchant), b = normName(t.merchant);
  if (a.length < 3 || b.length < 3) return false;
  return a === b || b.startsWith(a.slice(0, Math.max(4, Math.min(a.length, 8)))) || a.startsWith(b.slice(0, Math.max(4, Math.min(b.length, 8))));
}

/** What the offer pays on `spentCents` at the merchant, in cents (points at `cpp`). */
export function offerPayout(o: TrackOffer, spentCents: number, cpp = 1): number {
  if (o.minSpendCents != null && spentCents < o.minSpendCents) return 0;
  let v = 0;
  if (o.rewardKind === "fixed_cash") v = o.rewardValue * 100;
  else if (o.rewardKind === "percent") v = (spentCents * o.rewardValue) / 100;
  else if (o.rewardKind === "fixed_points") v = o.rewardValue * cpp;
  else v = (spentCents / 100) * o.rewardValue * cpp;
  return Math.round(o.maxRewardCents != null ? Math.min(v, o.maxRewardCents) : v);
}

/** Most an offer can pay, for "offer value" totals. Uncapped percent offers count only if a minimum spend gives a floor. */
export function offerMaxValue(o: TrackOffer, cpp = 1): number | null {
  if (o.rewardKind === "fixed_cash") return o.rewardValue * 100;
  if (o.rewardKind === "fixed_points") return Math.round(o.rewardValue * cpp);
  if (o.maxRewardCents != null) return o.maxRewardCents;
  if (o.minSpendCents != null) return offerPayout(o, o.minSpendCents, cpp);
  return null;
}

export function offerProgress(o: TrackOffer, txns: TrackTxn[], cpp = 1): Progress {
  const mine = txns.filter((t) => t.cardId === o.cardId && t.amountCents > 0 && t.postedOn >= o.sinceOn && (!o.expiresOn || t.postedOn <= o.expiresOn) && !isOfferCredit(t.merchant) && sameMerchant(o, t));
  const spent = mine.reduce((s, t) => s + t.amountCents, 0);
  return { spentCents: spent, purchases: mine.length, pct: o.minSpendCents ? Math.min(100, (spent / o.minSpendCents) * 100) : null, earnedCents: offerPayout(o, spent, cpp), qualified: mine.length > 0 && (o.minSpendCents == null || spent >= o.minSpendCents) };
}

export interface CreditMatch { offerId: string; txnId: string; postedOn: string; amountCents: number; how: "name" | "amount" }

/** Matches offer credits to offers. Each credit and each offer is used once. Unmatched credits are returned too. */
export function matchOfferCredits(offers: TrackOffer[], txns: TrackTxn[], cpp = 1): { matches: CreditMatch[]; unmatched: TrackTxn[] } {
  const credits = txns.filter((t) => t.amountCents < 0 && isOfferCredit(t.merchant)).sort((a, b) => a.postedOn.localeCompare(b.postedOn));
  const taken = new Set<string>();
  const matches: CreditMatch[] = [];
  const unmatched: TrackTxn[] = [];
  for (const c of credits) {
    const amount = -c.amountCents;
    const open = offers.filter((o) => o.cardId === c.cardId && !taken.has(o.id) && o.sinceOn <= c.postedOn);
    const byName = open.find((o) => normName(c.merchant).includes(normName(o.merchant).slice(0, Math.max(4, Math.min(normName(o.merchant).length, 10)))));
    const byAmount = byName ? null : open.find((o) => {
      const prog = offerProgress({ ...o, expiresOn: o.expiresOn && o.expiresOn > c.postedOn ? c.postedOn : o.expiresOn }, txns.filter((t) => t.postedOn <= c.postedOn), cpp);
      if (!prog.qualified) return false;
      if (o.rewardKind === "fixed_cash") return Math.abs(amount - o.rewardValue * 100) <= 1;
      if (o.maxRewardCents != null && Math.abs(amount - o.maxRewardCents) <= 1) return true;
      return o.rewardKind === "percent" && Math.abs(amount - prog.earnedCents) <= Math.max(2, prog.earnedCents * 0.02);
    });
    const hit = byName ?? byAmount;
    if (!hit) { unmatched.push(c); continue; }
    taken.add(hit.id);
    matches.push({ offerId: hit.id, txnId: c.id, postedOn: c.postedOn, amountCents: amount, how: byName ? "name" : "amount" });
  }
  return { matches, unmatched };
}
