/**
 * Relevance of a card offer to this person, so the few that matter come first and the long tail of
 * brands they never buy from stays out of the way (still reachable by search).
 *   1. Purchase history: stores they actually bought from in the last 12 months (strongest).
 *   2. Well-known brands: merchants in Stackwell's merchant list (national chains people commonly use).
 * Within each tier: offers already added, then ending soon, then bigger rewards.
 */
export interface SpendStat { count: number; cents: number; lastOn: string }
export interface RankInput { merchant: string; merchantId: string | null; status: string; expiresOn: string | null; rewardValue: number; rewardKind: string }
export interface Relevance { score: number; tier: "history" | "brand" | "other"; reason: string | null }

export const normName = (s: string) => s.toLowerCase().replace(/^(sq|tst|sp|pp|paypal)\s*\*\s*/, "").replace(/['’]s\b/g, "s").replace(/[^a-z0-9]/g, "");

/** Spend per merchant from transactions, keyed by merchant id and by normalized name. */
export function spendIndex(txns: { merchant: string; merchantId: string | null; amountCents: number; postedOn: string }[]): Map<string, SpendStat> {
  const idx = new Map<string, SpendStat>();
  const add = (k: string, t: { amountCents: number; postedOn: string }) => {
    const cur = idx.get(k) ?? { count: 0, cents: 0, lastOn: "" };
    idx.set(k, { count: cur.count + 1, cents: cur.cents + t.amountCents, lastOn: t.postedOn > cur.lastOn ? t.postedOn : cur.lastOn });
  };
  for (const t of txns) {
    if (t.amountCents <= 0) continue;
    if (t.merchantId) add(`id:${t.merchantId}`, t);
    const n = normName(t.merchant);
    if (n.length >= 3) add(`n:${n}`, t);
  }
  return idx;
}

function historyFor(o: RankInput, idx: Map<string, SpendStat>): SpendStat | null {
  if (o.merchantId && idx.has(`id:${o.merchantId}`)) return idx.get(`id:${o.merchantId}`)!;
  const n = normName(o.merchant);
  if (n.length < 4) return idx.get(`n:${n}`) ?? null;
  const sum: SpendStat = { count: 0, cents: 0, lastOn: "" };
  for (const [k, v] of idx) {
    if (!k.startsWith("n:")) continue;
    const m = k.slice(2);
    // "lowes" matches "lowes1234renton"; "target" matches "targetcom". Differently worded names add up.
    if (m === n || (m.length >= 4 && (m.startsWith(n) || n.startsWith(m)))) {
      sum.count += v.count; sum.cents += v.cents;
      if (v.lastOn > sum.lastOn) sum.lastOn = v.lastOn;
    }
  }
  return sum.count ? sum : null;
}

export function offerRelevance(o: RankInput, idx: Map<string, SpendStat>, on: string): Relevance {
  const h = historyFor(o, idx);
  const soon = o.expiresOn && o.expiresOn >= on && Date.parse(o.expiresOn) - Date.parse(on) <= 7 * 86400000 ? 3 : 0;
  const added = o.status === "activated" ? 5 : 0;
  if (h) {
    return { score: 100 + Math.min(40, h.count * 4) + Math.min(20, h.cents / 5000) + added + soon, tier: "history", reason: `You shopped here ${h.count} time${h.count === 1 ? "" : "s"} in the last year` };
  }
  if (o.merchantId) return { score: 40 + added + soon, tier: "brand", reason: "Popular brand" };
  return { score: added + soon, tier: "other", reason: null };
}

export function rankOffers<T extends RankInput>(offers: T[], idx: Map<string, SpendStat>, on: string): (T & { relevance: Relevance })[] {
  return offers.map((o) => ({ ...o, relevance: offerRelevance(o, idx, on) }))
    .sort((a, b) => b.relevance.score - a.relevance.score || (a.expiresOn ?? "9999").localeCompare(b.expiresOn ?? "9999") || b.rewardValue - a.rewardValue);
}
