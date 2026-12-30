import "server-only";
import { addDays, today } from "@/domain/dates";
import { isCardFee, pricePurchases, type PricedTxn } from "@/domain/insights";
import { activityInputs } from "./insights";

export type RowKind = "purchase" | "refunded" | "card_fee" | "payment" | "credit";
export interface ActivityRow {
  id: string; postedOn: string; merchant: string; merchantId: string | null; category: string; amountCents: number; source: string;
  cardId: string; cardName: string; last4: string | null; kind: RowKind;
  /** Amount after refunds for purchases. */
  netCents: number; refundedCents: number; priced: PricedTxn | null; portal: boolean;
}

const PAYMENT = /\b(payment|autopay|thank you|directpay|online pymt|pymt)\b/i;

/** Every card transaction in [from, to], classified and priced. Newest first. */
export async function activity(userId: string, from: string, to: string, opts: { skipBetter?: boolean } = {}) {
  const { wallet, cards, rows, purchases, excluded, heldOn } = await activityInputs(userId, from, to);
  const priced = pricePurchases(cards, purchases, { heldOn, skipBetter: opts.skipBetter });
  const byId = new Map(wallet.map((w) => [w.uc.id, w]));
  const net = new Map(purchases.map((p) => [p.id, p]));
  const refunded = new Set(excluded.filter((e) => e.reason === "refunded").map((e) => e.txnId));
  const portal = new Set(excluded.filter((e) => e.reason === "issuer_portal").map((e) => e.txnId));
  const out: ActivityRow[] = rows.map((t) => {
    const w = byId.get(t.userCardId);
    const p = net.get(t.id);
    const kind: RowKind = t.amountCents > 0 ? (isCardFee(t.merchant) ? "card_fee" : refunded.has(t.id) ? "refunded" : "purchase") : PAYMENT.test(t.merchant) ? "payment" : "credit";
    return {
      id: t.id, postedOn: t.postedOn, merchant: t.merchant, merchantId: t.merchantId, category: t.category, amountCents: t.amountCents, source: t.source,
      cardId: t.userCardId, cardName: w?.displayName ?? "Removed card", last4: w?.uc.last4 ?? null, kind,
      netCents: p?.amountCents ?? (kind === "refunded" ? 0 : t.amountCents), refundedCents: p?.refundedCents ?? (kind === "refunded" ? t.amountCents : 0),
      priced: priced.get(t.id) ?? null, portal: portal.has(t.id),
    };
  });
  return { rows: out, wallet };
}

/* ------------------------------- weekly card ------------------------------- */

/** Sunday-to-Saturday week containing `on`, shifted by `offset` weeks. */
export function weekRange(offset: number, on = today()): { from: string; to: string } {
  const d = new Date(`${on}T00:00:00Z`);
  const from = addDays(on, -d.getUTCDay() + offset * 7);
  return { from, to: addDays(from, 6) };
}

export async function weeklyInsights(userId: string, offset = 0, on = today()) {
  const { from, to } = weekRange(offset, on);
  const { rows } = await activity(userId, from, to);
  const buys = rows.filter((r) => r.kind === "purchase");
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(from, i);
    const mine = buys.filter((r) => r.postedOn === date);
    return { date, spentCents: mine.reduce((s, r) => s + r.netCents, 0), wrongCard: mine.some((r) => r.priced?.better) };
  });
  return {
    from, to, offset, isCurrent: offset === 0,
    earnedCents: buys.reduce((s, r) => s + (r.priced?.earnedCents ?? 0), 0),
    missedCents: buys.reduce((s, r) => s + (r.priced?.better ? r.priced.better.valueCents - r.priced.earnedCents : 0), 0),
    spentCents: buys.reduce((s, r) => s + r.netCents, 0),
    days, purchases: buys.length,
  };
}

/* --------------------------------- insights -------------------------------- */

export type Unit = "week" | "month" | "quarter" | "year";
const COUNT: Record<Unit, number> = { week: 8, month: 6, quarter: 4, year: 5 };

function periodStart(unit: Unit, date: string): string {
  const [y, m] = date.split("-").map(Number);
  if (unit === "week") return weekRange(0, date).from;
  if (unit === "month") return `${y}-${String(m).padStart(2, "0")}-01`;
  if (unit === "quarter") return `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
  return `${y}-01-01`;
}
function shift(unit: Unit, start: string, n: number): string {
  if (unit === "week") return addDays(start, 7 * n);
  const [y, m] = start.split("-").map(Number);
  const months = unit === "month" ? n : unit === "quarter" ? 3 * n : 12 * n;
  const total = y * 12 + (m - 1) + months;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}-01`;
}
export function periodLabel(unit: Unit, start: string): string {
  const d = new Date(`${start}T00:00:00Z`);
  if (unit === "week") return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  if (unit === "month") return d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  if (unit === "quarter") return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${String(d.getUTCFullYear()).slice(2)}`;
  return String(d.getUTCFullYear());
}

export async function insightsSeries(userId: string, unit: Unit, selected: number | null, on = today()) {
  const last = periodStart(unit, on);
  const starts = Array.from({ length: COUNT[unit] }, (_, i) => shift(unit, last, i - (COUNT[unit] - 1)));
  const { rows } = await activity(userId, starts[0], on, { skipBetter: true });
  const periods = starts.map((start, i) => {
    const end = i + 1 < starts.length ? addDays(starts[i + 1], -1) : on;
    const mine = rows.filter((r) => r.postedOn >= start && r.postedOn <= end);
    const buys = mine.filter((r) => r.kind === "purchase");
    return { start, end, label: periodLabel(unit, start), spendCents: buys.reduce((s, r) => s + r.netCents, 0), earnedCents: buys.reduce((s, r) => s + (r.priced?.earnedCents ?? 0), 0), rows: mine };
  });
  const sel = selected != null && selected >= 0 && selected < periods.length ? selected : periods.length - 1;
  const p = periods[sel];
  const cats = new Map<string, { spend: number; earned: number; merchants: Map<string, { spend: number; earned: number; count: number }> }>();
  for (const r of p.rows.filter((x) => x.kind === "purchase")) {
    const c = cats.get(r.category) ?? { spend: 0, earned: 0, merchants: new Map() };
    c.spend += r.netCents; c.earned += r.priced?.earnedCents ?? 0;
    const m = c.merchants.get(r.merchant) ?? { spend: 0, earned: 0, count: 0 };
    m.spend += r.netCents; m.earned += r.priced?.earnedCents ?? 0; m.count++;
    c.merchants.set(r.merchant, m);
    cats.set(r.category, c);
  }
  const categories = [...cats.entries()].map(([category, c]) => ({
    category, spendCents: c.spend, earnedCents: c.earned,
    merchants: [...c.merchants.entries()].map(([name, m]) => ({ name, spendCents: m.spend, earnedCents: m.earned, count: m.count })).sort((a, b) => b.spendCents - a.spendCents),
  })).sort((a, b) => b.spendCents - a.spendCents);
  const excluded = {
    fees: p.rows.filter((r) => r.kind === "card_fee").reduce((s, r) => s + r.amountCents, 0),
    refunds: p.rows.filter((r) => r.kind === "credit" || r.kind === "refunded").reduce((s, r) => s + Math.abs(r.amountCents), 0),
    payments: p.rows.filter((r) => r.kind === "payment").reduce((s, r) => s + Math.abs(r.amountCents), 0),
  };
  const slim = (x: (typeof periods)[number]) => ({ start: x.start, end: x.end, label: x.label, spendCents: x.spendCents, earnedCents: x.earnedCents });
  return { unit, periods: periods.map(slim), selected: sel, current: slim(p), categories, excluded };
}
