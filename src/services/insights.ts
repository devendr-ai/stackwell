import "server-only";
import { addDays, addMonths, today } from "@/domain/dates";
import { monthlyEarned, prepareTxns, rewardCapture, type CaptureResult, type ExcludedTxn } from "@/domain/insights";
import { engineInputs, listTransactions } from "./wallet";

/** Fewer priced purchases than this and the capture rate is too noisy to show. */
export const MIN_PURCHASES = 5;

/** Wallet, raw activity and refund-netted purchases for [from, to]. Shared by insights, transactions and analytics. */
export async function activityInputs(userId: string, from: string, to: string) {
  const { wallet, cards } = await engineInputs(userId, to);
  // Refunds can post weeks after the purchase, so look back further than the window and net them first.
  const rows = await listTransactions(userId, { from: addDays(from, -120), to });
  const raw = rows.map((t) => ({ id: t.id, cardId: t.userCardId, postedOn: t.postedOn, merchant: t.merchant, merchantId: t.merchantId, category: t.category, amountCents: t.amountCents }));
  const { purchases, excluded } = prepareTxns(raw, cards);
  const held = new Map(wallet.map((w) => [w.uc.id, w.uc]));
  // A card counts as an option on a date if it was open then (open date unknown = assume open; closed cards stop at their close date).
  const heldOn = (id: string, date: string) => {
    const uc = held.get(id);
    if (!uc) return false;
    if (uc.openedOn && uc.openedOn > date) return false;
    if (uc.closedOn) return uc.closedOn >= date;
    return uc.isActive;
  };
  const inWindow = <T extends { postedOn: string }>(xs: T[]) => xs.filter((t) => t.postedOn >= from && t.postedOn <= to);
  return { wallet, cards, rows: inWindow(rows), purchases: inWindow(purchases), excluded: inWindow(excluded), heldOn, syncedCount: rows.filter((t) => t.source === "provider").length };
}

export interface RewardInsights { year: CaptureResult; monthly: { month: string; earnedCents: number }[]; enough: boolean; syncedCount: number }

/** Year-to-date capture and the 12-month earnings trend for the Overview. */
export async function rewardInsights(userId: string, on = today()): Promise<RewardInsights> {
  const from12 = `${addMonths(on, -11).slice(0, 7)}-01`;
  const { cards, purchases, heldOn, syncedCount } = await activityInputs(userId, from12, on);
  const year = rewardCapture(cards, purchases.filter((t) => t.postedOn >= `${on.slice(0, 4)}-01-01`), { heldOn });
  return { year, monthly: monthlyEarned(cards, purchases, from12.slice(0, 7), on.slice(0, 7)), enough: year.pricedCount >= MIN_PURCHASES, syncedCount };
}

export interface MissedReview { result: CaptureResult; excluded: ExcludedTxn[]; cardNames: Map<string, string>; enough: boolean; syncedCount: number }

/** Purchases in [from, to] where another card held that day would have earned more. */
export async function missedRewards(userId: string, from: string, to: string): Promise<MissedReview> {
  const { wallet, cards, purchases, excluded, heldOn, syncedCount } = await activityInputs(userId, from, to);
  const result = rewardCapture(cards, purchases, { heldOn });
  return { result, excluded, cardNames: new Map(wallet.map((w) => [w.uc.id, w.displayName])), enough: result.pricedCount >= MIN_PURCHASES, syncedCount };
}
