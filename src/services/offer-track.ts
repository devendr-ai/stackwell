import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { addDays, today } from "@/domain/dates";
import { matchOfferCredits, offerMaxValue, offerProgress, type Progress, type TrackOffer, type TrackTxn } from "@/domain/offer-track";
import { audit } from "@/lib/audit";
import { offerState } from "./offers";
import { getWallet, listTransactions } from "./wallet";

type OfferRow = typeof s.offers.$inferSelect;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const toTrack = (o: OfferRow): TrackOffer => ({ id: o.id, cardId: o.userCardId, merchant: o.merchant, merchantId: o.merchantId, rewardKind: o.rewardKind, rewardValue: o.rewardValue, maxRewardCents: o.maxRewardCents, minSpendCents: o.minSpendCents, expiresOn: o.expiresOn, status: o.status, sinceOn: iso(o.activatedAt ?? o.createdAt) });

async function load(userId: string, on: string) {
  const db = await getDb();
  const [rows, txns, wallet] = await Promise.all([db.select().from(s.offers).where(eq(s.offers.userId, userId)), listTransactions(userId, { from: addDays(on, -400), to: on }), getWallet(userId)]);
  const tt: TrackTxn[] = txns.map((t) => ({ id: t.id, cardId: t.userCardId, merchant: t.merchant, merchantId: t.merchantId, amountCents: t.amountCents, postedOn: t.postedOn }));
  const cpp = new Map(wallet.map((w) => [w.uc.id, w.cpp]));
  return { db, rows, tt, wallet, cpp };
}

/**
 * Marks offers as used when their statement credit shows up in card activity, and records the amount saved.
 * Safe to run any number of times. Credits already linked to an offer are not reused.
 */
export async function reconcileOffers(userId: string, on = today()): Promise<{ matched: number }> {
  const { db, rows, tt } = await load(userId, on);
  const linked = new Set(rows.map((o) => o.creditTxnId).filter(Boolean));
  const candidates = rows.filter((o) => !o.creditTxnId && (o.status === "activated" || o.status === "used")).map(toTrack);
  const { matches } = matchOfferCredits(candidates, tt.filter((t) => !linked.has(t.id)));
  for (const m of matches) {
    await db.update(s.offers).set({ status: "used", usedOn: m.postedOn, savedCents: m.amountCents, creditTxnId: m.txnId }).where(and(eq(s.offers.id, m.offerId), isNull(s.offers.creditTxnId)));
  }
  if (matches.length) await audit({ userId, actor: "system", action: "offers.credits_matched", meta: { count: matches.length } });
  return { matched: matches.length };
}

export interface OfferTracking { progress: Map<string, Progress>; summary: { activeCards: number; openOffers: number; addedOffers: number; offerValueCents: number; savedYearCents: number; savedLifetimeCents: number; endingSoon: number; feesCents: number }; savings: { merchant: string; cardId: string; amountCents: number; postedOn: string; matched: boolean }[] }

/** Progress for open offers, savings from credits, and the account summary tiles. */
export async function offerTracking(userId: string, on = today()): Promise<OfferTracking> {
  const { rows, tt, wallet, cpp } = await load(userId, on);
  const linked = new Set(rows.map((o) => o.creditTxnId).filter(Boolean));
  const open = rows.filter((o) => { const st = offerState(o, on); return st === "available" || st === "activated"; });
  const progress = new Map<string, Progress>();
  for (const o of open) if (o.status === "activated") progress.set(o.id, offerProgress(toTrack(o), tt, cpp.get(o.userCardId) ?? 1));
  const { unmatched } = matchOfferCredits([], tt.filter((t) => !linked.has(t.id)));
  const savings = [
    ...rows.filter((o) => o.status === "used" && o.savedCents).map((o) => ({ merchant: o.merchant, cardId: o.userCardId, amountCents: o.savedCents!, postedOn: o.usedOn ?? iso(o.createdAt), matched: true })),
    ...unmatched.map((t) => ({ merchant: t.merchant, cardId: t.cardId, amountCents: -t.amountCents, postedOn: t.postedOn, matched: false })),
  ].sort((a, b) => b.postedOn.localeCompare(a.postedOn));
  const year = on.slice(0, 4);
  const active = wallet.filter((w) => w.uc.isActive);
  return {
    progress, savings,
    summary: {
      activeCards: active.length,
      openOffers: open.length,
      addedOffers: open.filter((o) => o.status === "activated").length,
      offerValueCents: open.reduce((sum, o) => sum + (offerMaxValue(toTrack(o), cpp.get(o.userCardId) ?? 1) ?? 0), 0),
      savedYearCents: savings.filter((x) => x.postedOn.startsWith(year)).reduce((sum, x) => sum + x.amountCents, 0),
      savedLifetimeCents: savings.reduce((sum, x) => sum + x.amountCents, 0),
      endingSoon: open.filter((o) => o.expiresOn && o.expiresOn >= on && o.expiresOn <= addDays(on, 7)).length,
      feesCents: active.reduce((sum, w) => sum + (w.card.annualFeeCents ?? 0), 0),
    },
  };
}
