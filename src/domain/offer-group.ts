import { normName } from "./offer-rank";

/**
 * The same offer often appears once per card (a bank shows "Chevron 2% back" on each of your cards).
 * Group them into one entry with the list of cards, keeping the ranking order of the best copy.
 */
export interface Groupable { id: string; merchant: string; rewardKind: string; rewardValue: number; minSpendCents: number | null; maxRewardCents: number | null; expiresOn: string | null; state: string }
export interface OfferGroup<T extends Groupable> { key: string; first: T; items: T[]; addedCount: number; openCount: number; expiresOn: string | null }

export const offerGroupKey = (o: Groupable) => `${normName(o.merchant)}|${o.rewardKind}|${o.rewardValue}|${o.minSpendCents ?? ""}|${o.maxRewardCents ?? ""}`;

export function groupOffers<T extends Groupable>(offers: T[]): OfferGroup<T>[] {
  const map = new Map<string, OfferGroup<T>>();
  for (const o of offers) {
    const key = offerGroupKey(o);
    const g = map.get(key);
    if (!g) { map.set(key, { key, first: o, items: [o], addedCount: o.state === "activated" ? 1 : 0, openCount: o.state === "activated" || o.state === "available" ? 1 : 0, expiresOn: o.expiresOn }); continue; }
    g.items.push(o);
    if (o.state === "activated") g.addedCount++;
    if (o.state === "activated" || o.state === "available") g.openCount++;
    if (o.expiresOn && (!g.expiresOn || o.expiresOn < g.expiresOn)) g.expiresOn = o.expiresOn;
  }
  return [...map.values()];
}
