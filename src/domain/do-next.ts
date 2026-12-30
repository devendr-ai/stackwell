/**
 * "Do next": the few actions on Home that save the most money soonest.
 * Pure ranking; the service gathers candidates from credits, rotating categories, bonuses, renewals and offers.
 */
export type DoNextKind = "reconnect" | "activate" | "credit" | "bonus" | "renewal" | "offer";

export interface DoNextItem {
  /** Stable per occurrence (includes the period, quarter or renewal date), so hiding one does not hide the next. */
  key: string;
  kind: DoNextKind;
  title: string;
  detail: string;
  /** Money at stake in cents, when it can be said honestly. */
  valueCents: number | null;
  /** Days until it is too late; null when there is no deadline. */
  daysLeft: number | null;
  action: { label: string; href: string; external?: boolean };
  /** Broken sync cannot be hidden: everything else depends on it. */
  hideable: boolean;
}

/** Fixed urgency per kind, for items with no deadline or no value. */
const BASE: Record<DoNextKind, number> = { reconnect: 1000, activate: 60, renewal: 40, bonus: 50, credit: 30, offer: 20 };

/** Higher is more urgent: money at stake, weighted up as the deadline nears. */
export function doNextScore(i: DoNextItem): number {
  const dollars = (i.valueCents ?? 0) / 100;
  const urgency = i.daysLeft == null ? 1 : i.daysLeft <= 2 ? 4 : i.daysLeft <= 7 ? 2.5 : i.daysLeft <= 14 ? 1.5 : 1;
  return BASE[i.kind] + dollars * urgency;
}

/** Visible items, most urgent first. Hidden keys are skipped. */
export function rankDoNext(items: DoNextItem[], hidden: Record<string, string> = {}): DoNextItem[] {
  return items.filter((i) => !(i.hideable && hidden[i.key])).sort((a, b) => doNextScore(b) - doNextScore(a) || (a.daysLeft ?? 999) - (b.daysLeft ?? 999));
}

/** Drop hide records older than a year so the list does not grow forever. */
export function pruneHidden(hidden: Record<string, string>, on: string): Record<string, string> {
  const cutoff = `${Number(on.slice(0, 4)) - 1}${on.slice(4)}`;
  return Object.fromEntries(Object.entries(hidden).filter(([, d]) => d >= cutoff));
}
