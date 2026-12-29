import "server-only";
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { ExtraBenefit } from "@/db/schema";
import { benefitStatus, nextRenewal, type BenefitStatus } from "@/domain/benefits";
import { daysBetween, today } from "@/domain/dates";
import type { Benefit } from "@/domain/types";
import { audit } from "@/lib/audit";
import { NotFoundError, UserError } from "@/lib/errors";
import { getWallet, ownedCard, type WalletItem } from "./wallet";

const s = schema;

function extraToBenefit(e: ExtraBenefit): Benefit {
  return { key: e.key, name: e.name, type: "statement_credit", category: "other", amountCents: e.amountCents, periodUnit: e.periodUnit, periodCount: 1, anchor: e.anchor, isOneTime: e.isOneTime, requiresEnrollment: false, sourceId: "user-custom", verification: "verified", lastReviewed: null, description: "Added by you." };
}

/** Catalog benefits plus any the user added to this card. */
export const cardBenefits = (item: WalletItem): Benefit[] => [...item.card.benefits, ...item.uc.extraBenefits.map(extraToBenefit)];

export interface BenefitView { item: WalletItem; benefit: Benefit; status: BenefitStatus; enrolled: boolean; hidden: boolean; reminderDays: number | null; isUserAdded: boolean }

export async function benefitsOverview(userId: string, on = today()): Promise<BenefitView[]> {
  const wallet = await getWallet(userId);
  const ids = wallet.map((w) => w.uc.id);
  if (!ids.length) return [];
  const db = await getDb();
  const [states, usage] = await Promise.all([
    db.select().from(s.benefitState).where(inArray(s.benefitState.userCardId, ids)),
    db.select().from(s.benefitUsage).where(eq(s.benefitUsage.userId, userId)),
  ]);
  const out: BenefitView[] = [];
  for (const item of wallet) {
    for (const benefit of cardBenefits(item)) {
      const st = states.find((x) => x.userCardId === item.uc.id && x.benefitKey === benefit.key);
      const status = benefitStatus(benefit, { on, openedOn: item.uc.openedOn, cardActive: item.uc.isActive, enrolled: st?.enrolled ?? false, usage: usage.filter((u) => u.userCardId === item.uc.id && u.benefitKey === benefit.key) });
      out.push({ item, benefit, status, enrolled: st?.enrolled ?? false, hidden: st?.hidden ?? false, reminderDays: st?.reminderDays ?? null, isUserAdded: benefit.sourceId === "user-custom" });
    }
  }
  return out;
}

async function findBenefit(userId: string, userCardId: string, key: string) {
  const item = (await getWallet(userId)).find((w) => w.uc.id === userCardId);
  if (!item) throw new NotFoundError("Card");
  const benefit = cardBenefits(item).find((b) => b.key === key);
  if (!benefit) throw new NotFoundError("Benefit");
  return { item, benefit };
}

export async function logBenefitUsage(userId: string, userCardId: string, key: string, u: { usedOn: string; amountCents: number; note?: string | null }) {
  const { benefit } = await findBenefit(userId, userCardId, key);
  if (u.amountCents <= 0) throw new UserError("Amount must be greater than zero.");
  if (u.usedOn > today()) throw new UserError("Usage date cannot be in the future.");
  const db = await getDb();
  const [row] = await db.insert(s.benefitUsage).values({ userId, userCardId, benefitKey: key, benefitName: benefit.name, usedOn: u.usedOn, amountCents: u.amountCents, note: u.note?.slice(0, 300) || null }).returning();
  await audit({ userId, actor: "user", action: "benefit.usage_recorded", entity: "user_card", entityId: userCardId, meta: { benefitKey: key } });
  return row;
}

export async function deleteBenefitUsage(userId: string, id: string) {
  const db = await getDb();
  const res = await db.delete(s.benefitUsage).where(and(eq(s.benefitUsage.id, id), eq(s.benefitUsage.userId, userId))).returning({ id: s.benefitUsage.id });
  if (!res.length) throw new NotFoundError("Usage entry");
  await audit({ userId, actor: "user", action: "benefit.usage_deleted", entity: "benefit_usage", entityId: id });
}

export async function setBenefitState(userId: string, userCardId: string, key: string, patch: { enrolled?: boolean; hidden?: boolean; reminderDays?: number | null }) {
  await findBenefit(userId, userCardId, key);
  const db = await getDb();
  await db.insert(s.benefitState).values({ userCardId, benefitKey: key, ...patch }).onConflictDoUpdate({ target: [s.benefitState.userCardId, s.benefitState.benefitKey], set: patch });
  if (patch.enrolled !== undefined) await audit({ userId, actor: "user", action: patch.enrolled ? "benefit.marked_enrolled" : "benefit.marked_not_enrolled", entity: "user_card", entityId: userCardId, meta: { benefitKey: key } });
}

export async function addExtraBenefit(userId: string, userCardId: string, b: Omit<ExtraBenefit, "key">) {
  const row = await ownedCard(userId, userCardId);
  if (!b.name.trim()) throw new UserError("Benefit name is required.");
  if (b.amountCents <= 0) throw new UserError("Value must be greater than zero.");
  if (!b.isOneTime && (!b.periodUnit || !b.anchor)) throw new UserError("Choose how often the benefit renews.");
  const db = await getDb();
  await db.update(s.userCards).set({ extraBenefits: [...row.extraBenefits, { ...b, name: b.name.trim().slice(0, 80), key: `user-${crypto.randomUUID().slice(0, 8)}` }] }).where(eq(s.userCards.id, userCardId));
  await audit({ userId, actor: "user", action: "benefit.custom_added", entity: "user_card", entityId: userCardId });
}

export async function removeExtraBenefit(userId: string, userCardId: string, key: string) {
  const row = await ownedCard(userId, userCardId);
  const db = await getDb();
  await db.update(s.userCards).set({ extraBenefits: row.extraBenefits.filter((e) => e.key !== key) }).where(eq(s.userCards.id, userCardId));
}

export async function usageHistory(userId: string, opts: { from?: string; to?: string; limit?: number } = {}) {
  const db = await getDb();
  return db.select().from(s.benefitUsage).where(and(eq(s.benefitUsage.userId, userId), opts.from ? gte(s.benefitUsage.usedOn, opts.from) : undefined, opts.to ? lte(s.benefitUsage.usedOn, opts.to) : undefined))
    .orderBy(desc(s.benefitUsage.usedOn), desc(s.benefitUsage.createdAt)).limit(opts.limit ?? 500);
}

/* ------------------- welcome bonuses & spend thresholds ------------------- */

export type TrackerRow = typeof s.spendTrackers.$inferSelect;
export interface TrackerView { tracker: TrackerRow; cardName: string; spentCents: number; syncedSpendCents: number; remainingCents: number; pct: number; daysLeft: number; state: "in_progress" | "earned" | "missed" | "at_risk"; pacePerDayCents: number }

export async function listTrackers(userId: string, on = today()): Promise<TrackerView[]> {
  const db = await getDb();
  const [rows, wallet, txns] = await Promise.all([
    db.select().from(s.spendTrackers).where(eq(s.spendTrackers.userId, userId)).orderBy(s.spendTrackers.deadline),
    getWallet(userId),
    db.select().from(s.transactions).where(eq(s.transactions.userId, userId)),
  ]);
  return rows.map((t) => {
    // Synced or logged transactions inside the window count automatically; manual spend is added on top for spend we cannot see.
    const synced = txns.filter((x) => x.userCardId === t.userCardId && x.postedOn >= t.startOn && x.postedOn <= t.deadline && x.amountCents > 0).reduce((sum, x) => sum + x.amountCents, 0);
    const spent = synced + t.manualSpentCents;
    const remaining = Math.max(0, t.spendRequiredCents - spent);
    const daysLeft = daysBetween(on, t.deadline);
    const state: TrackerView["state"] = t.status === "earned" || remaining === 0 ? "earned" : daysLeft < 0 || t.status === "missed" ? "missed" : daysLeft <= 21 ? "at_risk" : "in_progress";
    return { tracker: t, cardName: wallet.find((w) => w.uc.id === t.userCardId)?.displayName ?? "Removed card", spentCents: spent, syncedSpendCents: synced, remainingCents: remaining, pct: Math.min(100, (spent / t.spendRequiredCents) * 100), daysLeft, state, pacePerDayCents: daysLeft > 0 ? remaining / daysLeft : remaining };
  });
}

export interface TrackerInput { userCardId: string; kind: TrackerRow["kind"]; title: string; rewardAmount: number; rewardUnit: TrackerRow["rewardUnit"]; spendRequiredCents: number; manualSpentCents: number; startOn: string; deadline: string }

export async function createTracker(userId: string, i: TrackerInput) {
  await ownedCard(userId, i.userCardId);
  if (!i.title.trim()) throw new UserError("Title is required.");
  if (i.spendRequiredCents <= 0) throw new UserError("Required spend must be greater than zero.");
  if (i.deadline <= i.startOn) throw new UserError("Deadline must be after the start date.");
  const db = await getDb();
  const [row] = await db.insert(s.spendTrackers).values({ userId, ...i, title: i.title.trim().slice(0, 120) }).returning();
  await audit({ userId, actor: "user", action: "tracker.created", entity: "spend_tracker", entityId: row.id, meta: { kind: i.kind } });
  return row;
}

export async function updateTracker(userId: string, id: string, patch: { manualSpentCents?: number; status?: TrackerRow["status"] }) {
  const db = await getDb();
  const res = await db.update(s.spendTrackers).set(patch).where(and(eq(s.spendTrackers.id, id), eq(s.spendTrackers.userId, userId))).returning({ id: s.spendTrackers.id });
  if (!res.length) throw new NotFoundError("Tracker");
  await audit({ userId, actor: "user", action: "tracker.updated", entity: "spend_tracker", entityId: id, meta: patch.status ? { status: patch.status } : {} });
}

export async function deleteTracker(userId: string, id: string) {
  const db = await getDb();
  const res = await db.delete(s.spendTrackers).where(and(eq(s.spendTrackers.id, id), eq(s.spendTrackers.userId, userId))).returning({ id: s.spendTrackers.id });
  if (!res.length) throw new NotFoundError("Tracker");
}

/** Upcoming annual-fee dates for cards with a known open date. */
export async function renewals(userId: string, on = today()) {
  const wallet = await getWallet(userId);
  return wallet.filter((w) => w.uc.isActive).map((w) => ({ item: w, date: nextRenewal(w.uc.feeRenewsOn, w.uc.openedOn, on), source: w.uc.feeRenewsOn ? (w.uc.feeRenewsSource ?? "manual") : w.uc.openedOn ? "open date" : null }))
    .map((r) => ({ ...r, daysLeft: r.date ? daysBetween(on, r.date) : null }))
    .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
}
