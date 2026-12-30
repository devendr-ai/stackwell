import { normName } from "./offer-rank";

/**
 * Finds subscriptions and other recurring charges in card purchases: the same merchant charging a similar
 * amount on a steady schedule. Needs at least two charges (three for weekly); amounts within 20% or $3.
 */
export interface RecTxn { id: string; merchant: string; category: string; amountCents: number; postedOn: string; cardId: string }
export type Cadence = "weekly" | "monthly" | "quarterly" | "yearly";
export interface Recurring {
  key: string; merchant: string; category: string; cadence: Cadence; amountCents: number; lastOn: string; nextOn: string;
  count: number; cardId: string; monthlyCents: number; charges: { postedOn: string; amountCents: number }[];
}

const CADENCE: { c: Cadence; min: number; max: number; days: number; perMonth: number; minCount: number }[] = [
  { c: "weekly", min: 6, max: 8, days: 7, perMonth: 52 / 12, minCount: 3 },
  { c: "monthly", min: 26, max: 35, days: 30, perMonth: 1, minCount: 2 },
  { c: "quarterly", min: 85, max: 97, days: 91, perMonth: 1 / 3, minCount: 2 },
  { c: "yearly", min: 350, max: 380, days: 365, perMonth: 1 / 12, minCount: 2 },
];

/** Everyday spending: repeat visits are not subscriptions unless the amount is practically identical. */
const VARIABLE = new Set(["groceries", "online_groceries", "gas", "dining", "food_delivery", "superstores", "wholesale_clubs", "drugstores", "department_stores", "home_improvement", "rideshare", "transit"]);

const day = (s: string) => Date.parse(`${s}T00:00:00Z`) / 86400000;
const iso = (d: number) => new Date(d * 86400000).toISOString().slice(0, 10);
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

export function detectRecurring(txns: RecTxn[], on: string): Recurring[] {
  const groups = new Map<string, RecTxn[]>();
  for (const t of txns) {
    if (t.amountCents <= 0) continue;
    const k = normName(t.merchant).replace(/\d+$/, "").slice(0, 14);
    if (k.length < 3) continue;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const out: Recurring[] = [];
  for (const [key, all] of groups) {
    const list = [...all].sort((a, b) => a.postedOn.localeCompare(b.postedOn));
    if (list.length < 2) continue;
    const typical = median(list.map((t) => t.amountCents));
    const tol = VARIABLE.has(list[list.length - 1].category) ? Math.max(100, typical * 0.03) : Math.max(300, typical * 0.2);
    const similar = list.filter((t) => Math.abs(t.amountCents - typical) <= tol);
    if (similar.length < 2) continue;
    const gaps = similar.slice(1).map((t, i) => day(t.postedOn) - day(similar[i].postedOn)).filter((g) => g > 0);
    if (!gaps.length) continue;
    const gap = median(gaps);
    const fit = CADENCE.find((c) => gap >= c.min && gap <= c.max && similar.length >= c.minCount && gaps.filter((g) => g >= c.min * 0.8 && g <= c.max * 1.2).length >= Math.ceil(gaps.length * 0.6));
    if (!fit) continue;
    const last = similar[similar.length - 1];
    // Stopped subscriptions: no charge for more than two cycles.
    if (day(on) - day(last.postedOn) > fit.days * 2 + 5) continue;
    let next = day(last.postedOn) + fit.days;
    while (next < day(on)) next += fit.days;
    const amount = median(similar.slice(-3).map((t) => t.amountCents));
    out.push({
      key, merchant: last.merchant, category: last.category, cadence: fit.c, amountCents: amount, lastOn: last.postedOn, nextOn: iso(next),
      count: similar.length, cardId: last.cardId, monthlyCents: Math.round(amount * fit.perMonth), charges: similar.map((t) => ({ postedOn: t.postedOn, amountCents: t.amountCents })),
    });
  }
  return out.sort((a, b) => a.nextOn.localeCompare(b.nextOn));
}
