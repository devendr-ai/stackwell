import "server-only";
import { addDays, addMonths, today } from "@/domain/dates";
import { monthlyEarned, rewardCapture, type CaptureResult } from "@/domain/insights";
import { engineInputs, listTransactions } from "./wallet";

/** Fewer priced purchases than this and the capture rate is too noisy to show. */
export const MIN_PURCHASES = 5;

export interface RewardInsights {
  /** Year to date. */
  year: CaptureResult;
  /** Missed rewards in the last 30 days. */
  recent: CaptureResult;
  monthly: { month: string; earnedCents: number }[];
  enough: boolean;
  /** Purchases on file from a bank sync (not typed in or simulated). */
  syncedCount: number;
}

export async function rewardInsights(userId: string, on = today()): Promise<RewardInsights> {
  const { wallet, cards } = await engineInputs(userId, on);
  const from12 = `${addMonths(on, -11).slice(0, 7)}-01`;
  const rows = await listTransactions(userId, { from: from12, to: on });
  const txns = rows.map((t) => ({ id: t.id, cardId: t.userCardId, postedOn: t.postedOn, merchant: t.merchant, merchantId: t.merchantId, category: t.category, amountCents: t.amountCents }));
  const held = new Map(wallet.map((w) => [w.uc.id, w.uc]));
  // A card counts as an option on a date if it was open then (open date unknown = assume open; closed cards stop at their close date).
  const heldOn = (id: string, date: string) => {
    const uc = held.get(id);
    if (!uc) return false;
    if (uc.openedOn && uc.openedOn > date) return false;
    if (uc.closedOn) return uc.closedOn >= date;
    return uc.isActive;
  };
  const yearStart = `${on.slice(0, 4)}-01-01`;
  const recentStart = addDays(on, -29);
  const year = rewardCapture(cards, txns.filter((t) => t.postedOn >= yearStart), { heldOn });
  const recent = rewardCapture(cards, txns.filter((t) => t.postedOn >= recentStart), { heldOn });
  return {
    year, recent,
    monthly: monthlyEarned(cards, txns, from12.slice(0, 7), on.slice(0, 7)),
    enough: year.pricedCount >= MIN_PURCHASES,
    syncedCount: rows.filter((t) => t.source === "provider").length,
  };
}
