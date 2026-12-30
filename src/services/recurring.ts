import "server-only";
import { addDays, today } from "@/domain/dates";
import { recommend } from "@/domain/engine";
import { detectRecurring } from "@/domain/recurring";
import { activity } from "./activity";
import { engineInputs } from "./wallet";

/** Recurring charges found in the last ~13 months of purchases, with the best card for each. */
export async function recurringCharges(userId: string, on = today()) {
  const [{ rows, wallet }, { cards, offers, preference }] = await Promise.all([activity(userId, addDays(on, -400), on, { skipBetter: true }), engineInputs(userId, on)]);
  const buys = rows.filter((r) => r.kind === "purchase").map((r) => ({ id: r.id, merchant: r.merchant, category: r.category, amountCents: r.netCents, postedOn: r.postedOn, cardId: r.cardId }));
  const found = detectRecurring(buys, on);
  const byId = new Map(wallet.map((w) => [w.uc.id, w]));
  const priced = new Map(rows.map((r) => [r.id, r.priced]));
  const items = found.map((f) => {
    const rec = recommend(cards, { amountCents: f.amountCents, category: f.category, merchantName: f.merchant, date: on }, offers, preference);
    const lastRow = rows.find((r) => r.cardId === f.cardId && r.postedOn === f.lastOn && r.merchant === f.merchant);
    const usedEarned = lastRow ? priced.get(lastRow.id)?.earnedCents ?? 0 : 0;
    const best = rec.best && rec.best.cardId !== f.cardId && rec.best.totalValueCents - usedEarned >= 10 ? { cardId: rec.best.cardId, name: byId.get(rec.best.cardId)?.displayName ?? rec.best.cardName, valueCents: rec.best.totalValueCents, ratePct: rec.best.effectiveRatePct } : null;
    const w = byId.get(f.cardId);
    return { ...f, cardName: w?.displayName ?? "Removed card", last4: w?.uc.last4 ?? null, earnedCents: usedEarned, best };
  });
  // Monthly totals of these charges for the last 6 months.
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(`${on.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - (5 - i)); return d.toISOString().slice(0, 7); });
  const monthly = months.map((m) => ({ month: m, cents: items.reduce((s, it) => s + it.charges.filter((c) => c.postedOn.startsWith(m)).reduce((x, c) => x + c.amountCents, 0), 0) }));
  return { items, monthly, monthlyCents: items.reduce((s, i) => s + i.monthlyCents, 0) };
}
