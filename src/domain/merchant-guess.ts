import { normName } from "./offer-rank";

/**
 * When a store isn't in Stackwell's merchant list:
 *  1. your purchase history: how your bank categorized purchases at a store with that name
 *  2. clue words in the name ("Market", "Pizza", "Fuel", "Pharmacy")
 * Each answer says where it came from, so a guess is never presented as fact.
 */
export interface HistoryTxn { merchant: string; category: string; amountCents: number }
export interface HistoryHit { category: string; merchant: string; count: number }

export function historyCategory(query: string, txns: HistoryTxn[]): HistoryHit | null {
  const q = normName(query);
  if (q.length < 3) return null;
  const counts = new Map<string, number>();
  const names = new Map<string, number>();
  for (const t of txns) {
    if (t.amountCents <= 0 || t.category === "other") continue;
    const n = normName(t.merchant);
    if (!n.includes(q) && !(n.length >= 4 && q.startsWith(n))) continue;
    counts.set(t.category, (counts.get(t.category) ?? 0) + 1);
    names.set(t.merchant, (names.get(t.merchant) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!top) return null;
  const merchant = [...names.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return { category: top[0], merchant, count: [...counts.values()].reduce((a, b) => a + b, 0) };
}

/** Distinct store names from your purchases that match what you typed, most frequent first. */
export function historyStores(query: string, txns: HistoryTxn[], limit = 3): { merchant: string; category: string; count: number }[] {
  const q = normName(query);
  if (q.length < 2) return [];
  const by = new Map<string, { merchant: string; cats: Map<string, number>; count: number }>();
  for (const t of txns) {
    if (t.amountCents <= 0) continue;
    const n = normName(t.merchant);
    if (!n.includes(q)) continue;
    const key = n.replace(/\d+$/, "").slice(0, 24);
    const e = by.get(key) ?? { merchant: t.merchant, cats: new Map(), count: 0 };
    e.count++; e.cats.set(t.category, (e.cats.get(t.category) ?? 0) + 1);
    by.set(key, e);
  }
  return [...by.values()].sort((a, b) => b.count - a.count).slice(0, limit).map((e) => ({ merchant: e.merchant, category: [...e.cats.entries()].sort((a, b) => b[1] - a[1])[0][0], count: e.count }));
}

const CLUES: [RegExp, string][] = [
  [/\b(grocer(y|ies)|supermarket|market|foods?|farmers|produce|mart)\b/i, "groceries"],
  [/\b(gas|fuel|petro(leum)?|oil|station|chevron|shell)\b/i, "gas"],
  [/\b(ev charging|charging|supercharger)\b/i, "ev_charging"],
  [/\b(pharmacy|drug(s|store)?|rx|apothecary)\b/i, "drugstores"],
  [/\b(restaurant|cafe|café|coffee|espresso|bistro|grill|kitchen|diner|eatery|pizza|pizzeria|burger|taco|taqueria|sushi|ramen|pho|thai|curry|bbq|barbecue|bakery|bagel|donut|deli|sandwich|wings|steakhouse|tavern|pub|brew(ery|ing)?|bar)\b/i, "dining"],
  [/\b(hotel|inn|resort|suites|lodge|motel)\b/i, "hotels"],
  [/\b(airline|airways|air lines)\b/i, "flights"],
  [/\b(rent a car|car rental|rentals?)\b/i, "car_rental"],
  [/\b(cinema|theat(er|re)|movies|concert|tickets)\b/i, "entertainment"],
  [/\b(gym|fitness|yoga|pilates|crossfit)\b/i, "fitness"],
  [/\b(hardware|lumber|home improvement|garden center|nursery)\b/i, "home_improvement"],
  [/\b(parking|transit|metro|bus|train|rail|toll)\b/i, "transit"],
  [/\b(internet|wireless|mobile|cable|electric|energy|water|utility)\b/i, "utilities"],
];
export function categoryFromName(name: string): string | null {
  const hit = CLUES.find(([re]) => re.test(name));
  return hit ? hit[1] : null;
}
