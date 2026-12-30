import "server-only";
import { addDays, daysBetween, today } from "@/domain/dates";
import { nextRenewal } from "@/domain/benefits";
import { cardValue, DOWNGRADES, isBenefitCredit, type CardValue } from "@/domain/card-value";
import { isOfferCredit } from "@/domain/offer-track";
import { activity } from "./activity";
import { usageHistory } from "./benefits";
import { getDb, schema as s } from "@/db";
import { eq } from "drizzle-orm";

export interface CardValueRow extends CardValue {
  cardId: string; name: string; last4: string | null; catalogCardId: string | null; issuerName: string;
  renewsOn: string | null; daysToRenewal: number | null; spendCents: number; earnedCents: number; daysOfData: number; from: string;
  creditItems: { name: string; amountCents: number; postedOn: string }[];
  downgrades: { to: string; name: string; note?: string; held: boolean }[];
}

/** Value of each active card over the last 12 months (or since it was opened), soonest renewal first. */
export async function cardValues(userId: string, on = today()): Promise<CardValueRow[]> {
  const from = addDays(on, -364);
  const db = await getDb();
  const [{ rows, wallet }, usage, offers] = await Promise.all([activity(userId, from, on, { skipBetter: true }), usageHistory(userId, { from, to: on, limit: 5000 }), db.select().from(s.offers).where(eq(s.offers.userId, userId))]);
  const held = new Set(wallet.map((w) => w.uc.catalogCardId).filter(Boolean));
  const out: CardValueRow[] = [];
  for (const w of wallet.filter((x) => x.uc.isActive)) {
    const start = w.uc.openedOn && w.uc.openedOn > from ? w.uc.openedOn : from;
    const mine = rows.filter((r) => r.cardId === w.uc.id && r.postedOn >= start);
    const buys = mine.filter((r) => r.kind === "purchase");
    const creditItems = mine.filter((r) => isBenefitCredit(r.merchant, r.amountCents)).map((r) => ({ name: r.merchant, amountCents: -r.amountCents, postedOn: r.postedOn }));
    const offerCredits = offers.filter((o) => o.userCardId === w.uc.id && o.savedCents && (o.usedOn ?? "") >= start).reduce((sum, o) => sum + o.savedCents!, 0);
    const linked = new Set(offers.map((o) => o.creditTxnId).filter(Boolean));
    const looseOfferCredits = mine.filter((r) => r.amountCents < 0 && isOfferCredit(r.merchant) && !linked.has(r.id)).reduce((sum, r) => sum - r.amountCents, 0);
    const first = mine.map((r) => r.postedOn).sort()[0];
    const daysOfData = first ? daysBetween(first, on) + 1 : 0;
    const v = cardValue({
      feeCents: w.card.annualFeeCents ?? 0,
      spendCents: buys.reduce((sum, r) => sum + r.netCents, 0),
      earnedCents: buys.reduce((sum, r) => sum + (r.priced?.earnedCents ?? 0), 0),
      creditsDetectedCents: creditItems.reduce((sum, c) => sum + c.amountCents, 0),
      creditsRecordedCents: usage.filter((u) => u.userCardId === w.uc.id && u.usedOn >= start).reduce((sum, u) => sum + u.amountCents, 0),
      offerSavingsCents: offerCredits + looseOfferCredits,
      daysOfData,
    });
    const renewsOn = (w.card.annualFeeCents ?? 0) > 0 ? nextRenewal(w.uc.feeRenewsOn, w.uc.openedOn, on) : null;
    out.push({
      ...v, cardId: w.uc.id, name: w.displayName, last4: w.uc.last4, catalogCardId: w.uc.catalogCardId, issuerName: w.card.issuerName,
      renewsOn, daysToRenewal: renewsOn ? daysBetween(on, renewsOn) : null, spendCents: buys.reduce((sum, r) => sum + r.netCents, 0), earnedCents: buys.reduce((sum, r) => sum + (r.priced?.earnedCents ?? 0), 0), daysOfData, from: start,
      creditItems, downgrades: (w.uc.catalogCardId ? DOWNGRADES[w.uc.catalogCardId] ?? [] : []).map((d) => ({ ...d, held: held.has(d.to) })),
    });
  }
  return out.sort((a, b) => (a.feeCents > 0 ? 0 : 1) - (b.feeCents > 0 ? 0 : 1) || (a.daysToRenewal ?? 9999) - (b.daysToRenewal ?? 9999));
}
