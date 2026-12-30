import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { addDays, today } from "@/domain/dates";
import { rankOffers, spendIndex } from "@/domain/offer-rank";
import { isBadgeMerchant } from "@/domain/offer-text";
import { assertNoCardNumber } from "@/domain/guards";
import { findMerchant } from "@/domain/merchants";
import { audit } from "@/lib/audit";
import { NotFoundError, UserError } from "@/lib/errors";
import { getWallet, listTransactions, ownedCard } from "./wallet";

const s = schema;
export type OfferRow = typeof s.offers.$inferSelect;
/** Stored status plus the derived "expired" state (an unused offer past its end date). */
export type OfferState = "available" | "activated" | "used" | "expired";

export const offerState = (o: Pick<OfferRow, "status" | "expiresOn">, on = today()): OfferState => (o.status !== "used" && o.expiresOn && o.expiresOn < on ? "expired" : o.status);

export interface OfferInput {
  userCardId: string; merchant: string; rewardKind: OfferRow["rewardKind"]; rewardValue: number;
  maxRewardCents: number | null; minSpendCents: number | null; expiresOn: string | null; terms: string | null; activated: boolean; reminderDays: number | null;
}

function validate(i: OfferInput) {
  if (!i.merchant.trim()) throw new UserError("Merchant is required.");
  assertNoCardNumber({ Merchant: i.merchant, Terms: i.terms });
  if (!(i.rewardValue > 0)) throw new UserError("Reward value must be greater than zero.");
  if (i.rewardKind === "percent" && i.rewardValue > 100) throw new UserError("Percent back cannot exceed 100.");
}

export async function createOffer(userId: string, i: OfferInput) {
  await ownedCard(userId, i.userCardId);
  validate(i);
  const db = await getDb();
  const [row] = await db.insert(s.offers).values({
    userId, userCardId: i.userCardId, merchant: i.merchant.trim(), merchantId: findMerchant(i.merchant)?.id ?? null, rewardKind: i.rewardKind, rewardValue: i.rewardValue,
    maxRewardCents: i.maxRewardCents, minSpendCents: i.minSpendCents, expiresOn: i.expiresOn, terms: i.terms || null, status: i.activated ? "activated" : "available", activatedAt: i.activated ? new Date() : null, reminderDays: i.reminderDays, source: "manual",
  }).returning();
  await audit({ userId, actor: "user", action: "offer.created", entity: "offer", entityId: row.id, meta: { source: "manual", activated: i.activated } });
  return row;
}

async function owned(userId: string, id: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.offers).where(and(eq(s.offers.id, id), eq(s.offers.userId, userId)));
  if (!row) throw new NotFoundError("Offer");
  return row;
}

/**
 * Record an activation state change. For manual offers this only records what the user did with the issuer;
 * Stackwell does not activate anything on the issuer's side.
 */
export async function setOfferStatus(userId: string, id: string, status: OfferRow["status"]) {
  const row = await owned(userId, id);
  if (status !== "used" && offerState(row) === "expired") throw new UserError("This offer has expired.");
  const db = await getDb();
  await db.update(s.offers).set({ status, usedOn: status === "used" ? today() : null, ...(status === "activated" && !row.activatedAt ? { activatedAt: new Date() } : {}), ...(status !== "used" ? { savedCents: null, creditTxnId: null } : {}) }).where(eq(s.offers.id, id));
  await audit({ userId, actor: "user", action: `offer.marked_${status}`, entity: "offer", entityId: id, meta: { source: row.source, recordedOnly: row.source === "manual" } });
}

export async function updateOfferFlags(userId: string, id: string, patch: { favorite?: boolean; reminderDays?: number | null }) {
  await owned(userId, id);
  const db = await getDb();
  await db.update(s.offers).set(patch).where(eq(s.offers.id, id));
}

export async function deleteOffer(userId: string, id: string) {
  await owned(userId, id);
  const db = await getDb();
  await db.delete(s.offers).where(eq(s.offers.id, id));
  await audit({ userId, actor: "user", action: "offer.deleted", entity: "offer", entityId: id });
}

export interface OfferFilters { q?: string; cardId?: string; state?: OfferState | "all" | "open"; favorites?: boolean; source?: "manual" | "sandbox" | "provider" | "browser" }

export async function listOffers(userId: string, f: OfferFilters = {}) {
  const db = await getDb();
  const [rows, wallet] = await Promise.all([db.select().from(s.offers).where(eq(s.offers.userId, userId)), getWallet(userId)]);
  const cardName = new Map(wallet.map((w) => [w.uc.id, w.displayName]));
  const on = today();
  const q = (f.q ?? "").trim().toLowerCase();
  const rank: Record<OfferState, number> = { activated: 0, available: 1, used: 2, expired: 3 };
  return rows.map((o) => ({ ...o, state: offerState(o, on), cardName: cardName.get(o.userCardId) ?? "Removed card" }))
    // Older syncs could store a tile badge ("2d left", "cardArt") as the merchant; those aren't real offers to show.
    .filter((o) => !isBadgeMerchant(o.merchant))
    .filter((o) => (!q || o.merchant.toLowerCase().includes(q) || (o.terms ?? "").toLowerCase().includes(q)))
    .filter((o) => !f.cardId || o.userCardId === f.cardId)
    .filter((o) => !f.favorites || o.favorite)
    .filter((o) => !f.source || o.source === f.source)
    .filter((o) => !f.state || f.state === "all" ? true : f.state === "open" ? o.state === "available" || o.state === "activated" : o.state === f.state)
    .sort((a, b) => rank[a.state] - rank[b.state] || Number(b.favorite) - Number(a.favorite) || (a.expiresOn ?? "9999").localeCompare(b.expiresOn ?? "9999"));
}

/** Offers ordered by relevance to this person: stores from their purchases, then well-known brands, then the rest. */
export async function rankedOffers(userId: string, f: OfferFilters = {}, on = today()) {
  const [offers, txns] = await Promise.all([listOffers(userId, f), listTransactions(userId, { from: addDays(on, -364), to: on })]);
  return rankOffers(offers, spendIndex(txns), on);
}

export function describeOfferReward(o: Pick<OfferRow, "rewardKind" | "rewardValue" | "maxRewardCents" | "minSpendCents">): string {
  const cap = o.maxRewardCents != null ? `, up to $${(o.maxRewardCents / 100).toFixed(0)}` : "";
  const v = o.rewardValue;
  const head = o.rewardKind === "percent" ? `${v}% back` : o.rewardKind === "fixed_cash" ? `$${v} back` : o.rewardKind === "fixed_points" ? `${v.toLocaleString("en-US")} bonus points` : `+${v} points per $1`;
  return head + (o.rewardKind === "fixed_cash" || o.rewardKind === "fixed_points" ? "" : cap);
}
