import "server-only";
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { loadCards, loadPrograms } from "@/catalog/service";
import { categoryCovers, isKnownCategory } from "@/domain/categories";
import type { Calendar } from "@/domain/rotating";
import { calendarStart, quarterOf, today } from "@/domain/dates";
import { capKey, recommend, ruleApplies, type EngineCard, type EngineOffer, type Purchase } from "@/domain/engine";
import { assertNoCardNumber, normalizeLast4 } from "@/domain/guards";
import { findMerchant } from "@/domain/merchants";
import type { EarningRule, NormalizedCard, Program } from "@/domain/types";
import { audit } from "@/lib/audit";
import { NotFoundError, UserError } from "@/lib/errors";
import { getSettings } from "./accounts";
import { rotatingCalendars } from "./rotating";

const s = schema;
export type UserCardRow = typeof s.userCards.$inferSelect;
export interface WalletItem {
  uc: UserCardRow;
  card: NormalizedCard;
  program: Program;
  cpp: number;
  isCustom: boolean;
  displayName: string;
}

const CUSTOM_SOURCE = "user-custom";
const FALLBACK_PROGRAM: Program = { id: "other_points", name: "Other points", kind: "other", unitLabel: "points", defaultCpp: 1 };

/** The user's wallet with each card's terms resolved (catalog head version, or the user's custom definition). */
export async function getWallet(userId: string): Promise<WalletItem[]> {
  const db = await getDb();
  const rows = await db.select().from(s.userCards).where(eq(s.userCards.userId, userId)).orderBy(desc(s.userCards.isActive), s.userCards.createdAt);
  if (!rows.length) return [];
  const [catalog, programs, settings] = await Promise.all([
    loadCards([...new Set(rows.map((r) => r.catalogCardId).filter((x): x is string => !!x))]),
    loadPrograms(),
    getSettings(userId),
  ]);
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const progById = new Map(programs.map((p) => [p.id, p]));
  const out: WalletItem[] = [];
  for (const uc of rows) {
    const card = uc.custom ?? (uc.catalogCardId ? byId.get(uc.catalogCardId) : undefined);
    if (!card) continue;
    const program = progById.get(card.programId) ?? FALLBACK_PROGRAM;
    out.push({ uc, card, program, cpp: settings.valuations[program.id] ?? program.defaultCpp, isCustom: !!uc.custom, displayName: uc.nickname || card.name });
  }
  return out;
}

export async function getWalletItem(userId: string, id: string): Promise<WalletItem> {
  const item = (await getWallet(userId)).find((w) => w.uc.id === id);
  if (!item) throw new NotFoundError("Card");
  return item;
}

/** Ownership check used by every mutation. Returns the row or throws NotFound (never reveals other users' ids). */
export async function ownedCard(userId: string, id: string): Promise<UserCardRow> {
  const db = await getDb();
  const [row] = await db.select().from(s.userCards).where(and(eq(s.userCards.id, id), eq(s.userCards.userId, userId)));
  if (!row) throw new NotFoundError("Card");
  return row;
}

export interface CardDetailsInput { nickname?: string | null; last4?: string | null; openedOn?: string | null }

export async function addCatalogCard(userId: string, catalogCardId: string, d: CardDetailsInput = {}) {
  const [card] = await loadCards([catalogCardId]);
  if (!card) throw new NotFoundError("Catalog card");
  assertNoCardNumber({ Nickname: d.nickname });
  const db = await getDb();
  const [row] = await db.insert(s.userCards).values({ userId, catalogCardId, nickname: d.nickname || null, last4: normalizeLast4(d.last4), openedOn: d.openedOn || null }).returning();
  await audit({ userId, actor: "user", action: "wallet.card_added", entity: "user_card", entityId: row.id, meta: { catalogCardId } });
  return row;
}

export interface CustomCardInput extends CardDetailsInput {
  name: string; issuerName: string; programId: string; annualFeeCents: number; network: string;
  baseRate: number; bonuses: { category: string; multiplier: number }[];
}

export function buildCustomCard(input: CustomCardInput): NormalizedCard {
  const name = input.name.trim();
  if (!name) throw new UserError("Card name is required.");
  assertNoCardNumber({ "Card name": name, Issuer: input.issuerName, Nickname: input.nickname });
  if (!(input.baseRate >= 0 && input.baseRate <= 20)) throw new UserError("Base rate must be between 0 and 20.");
  const prov = { sourceId: CUSTOM_SOURCE, sourceUrl: null, lastReviewed: today(), verification: "verified" as const };
  const mk = (key: string, kind: EarningRule["kind"], multiplier: number, categories: string[]): EarningRule => ({ ...prov, key, kind, multiplier, categories, merchants: [], choiceOptions: [], selectCount: 1, channel: "any", requiresActivation: false, exclusions: [] });
  const bonuses = input.bonuses.filter((b) => b.category && b.multiplier > 0);
  for (const b of bonuses) {
    if (!isKnownCategory(b.category)) throw new UserError("Pick a category from the list.");
    if (b.multiplier > 30) throw new UserError("Bonus rate must be 30 or less.");
  }
  return {
    ...prov, id: `custom-${crypto.randomUUID()}`, issuerId: "custom", issuerName: input.issuerName.trim() || "Custom", programId: input.programId, name, network: input.network || "Other", variant: "personal",
    annualFeeCents: input.annualFeeCents, feeWaivedFirstYear: false, foreignTxFee: null, status: "active",
    rules: [mk("base", "base", input.baseRate, []), ...bonuses.map((b, i) => mk(`bonus-${i}`, "category", b.multiplier, [b.category]))],
    benefits: [], welcomeOffers: [],
  };
}

export async function addCustomCard(userId: string, input: CustomCardInput) {
  const programs = await loadPrograms();
  if (!programs.some((p) => p.id === input.programId)) throw new UserError("Pick a rewards program.");
  const custom = buildCustomCard(input);
  const db = await getDb();
  const [row] = await db.insert(s.userCards).values({ userId, custom, nickname: input.nickname || null, last4: normalizeLast4(input.last4), openedOn: input.openedOn || null }).returning();
  await audit({ userId, actor: "user", action: "wallet.custom_card_added", entity: "user_card", entityId: row.id });
  return row;
}

/** Replace a placeholder or custom card's terms with a catalog card, keeping its account link, history, and details. */
export async function identifyCard(userId: string, id: string, catalogCardId: string) {
  await ownedCard(userId, id);
  const [card] = await loadCards([catalogCardId]);
  if (!card) throw new NotFoundError("Catalog card");
  const db = await getDb();
  await db.update(s.userCards).set({ catalogCardId, custom: null, selections: {}, activations: {} }).where(and(eq(s.userCards.id, id), eq(s.userCards.userId, userId)));
  await audit({ userId, actor: "user", action: "wallet.card_identified", entity: "user_card", entityId: id, meta: { catalogCardId } });
}

/**
 * Merge a bank-synced card into a card the user added by hand, when both are the same physical card.
 * The manual card keeps its identity, open date, and history; it takes over the bank link, the account
 * snapshot, and the synced transactions and offers. The synced duplicate is then deleted.
 */
export async function mergeLinkedCard(userId: string, linkedId: string, manualId: string) {
  if (linkedId === manualId) throw new UserError("Choose a different card to merge into.");
  const linked = await ownedCard(userId, linkedId);
  const manual = await ownedCard(userId, manualId);
  if (!linked.connectionId || !linked.externalAccountId) throw new UserError("Only a card synced from a bank can be merged.");
  if (manual.connectionId) throw new UserError("That card is already synced from a bank. Choose a card you added by hand.");
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(s.userCards).set({
      connectionId: linked.connectionId, externalAccountId: linked.externalAccountId, dataSource: linked.dataSource, last4: manual.last4 ?? linked.last4,
      creditLimitCents: linked.creditLimitCents, balanceCents: linked.balanceCents, statementBalanceCents: linked.statementBalanceCents, minimumPaymentCents: linked.minimumPaymentCents,
      dueDate: linked.dueDate, autopay: linked.autopay === "unknown" ? manual.autopay : linked.autopay, rewardBalance: linked.rewardBalance ?? manual.rewardBalance,
      lastSyncedAt: linked.lastSyncedAt, snapshotUpdatedAt: linked.snapshotUpdatedAt,
    }).where(eq(s.userCards.id, manualId));
    for (const t of [s.transactions, s.offers, s.benefitUsage, s.spendTrackers]) await tx.update(t).set({ userCardId: manualId }).where(eq(t.userCardId, linkedId));
    await tx.delete(s.userCards).where(eq(s.userCards.id, linkedId));
  });
  await audit({ userId, actor: "user", action: "wallet.cards_merged", entity: "user_card", entityId: manualId, meta: { mergedFrom: linkedId } });
}

export async function updateCardDetails(userId: string, id: string, d: CardDetailsInput & { isActive?: boolean; closedOn?: string | null; feeRenewsOn?: string | null }) {
  await ownedCard(userId, id);
  assertNoCardNumber({ Nickname: d.nickname });
  const db = await getDb();
  await db.update(s.userCards).set({
    nickname: d.nickname === undefined ? undefined : d.nickname || null,
    last4: d.last4 === undefined ? undefined : normalizeLast4(d.last4),
    openedOn: d.openedOn === undefined ? undefined : d.openedOn || null,
    closedOn: d.closedOn === undefined ? undefined : d.closedOn || null,
    ...(d.feeRenewsOn === undefined ? {} : { feeRenewsOn: d.feeRenewsOn || null, feeRenewsSource: d.feeRenewsOn ? ("manual" as const) : null }),
    isActive: d.isActive,
  }).where(and(eq(s.userCards.id, id), eq(s.userCards.userId, userId)));
  await audit({ userId, actor: "user", action: "wallet.card_updated", entity: "user_card", entityId: id, meta: d.isActive === undefined ? {} : { isActive: d.isActive } });
}

export async function removeCard(userId: string, id: string) {
  await ownedCard(userId, id);
  const db = await getDb();
  await db.delete(s.userCards).where(and(eq(s.userCards.id, id), eq(s.userCards.userId, userId)));
  await audit({ userId, actor: "user", action: "wallet.card_removed", entity: "user_card", entityId: id });
}

export interface SnapshotInput { creditLimitCents: number | null; balanceCents: number | null; statementBalanceCents: number | null; minimumPaymentCents: number | null; dueDate: string | null; autopay: UserCardRow["autopay"]; rewardBalance: number | null }

/** Manual account snapshot. Refused for cards fed by a live connection so manual edits cannot mask synced data. */
export async function updateManualSnapshot(userId: string, id: string, snap: SnapshotInput) {
  const row = await ownedCard(userId, id);
  if (row.dataSource !== "manual") throw new UserError("This card is synced from a connection. Disconnect it to enter values manually.");
  const db = await getDb();
  await db.update(s.userCards).set({ ...snap, snapshotUpdatedAt: new Date() }).where(eq(s.userCards.id, id));
  await audit({ userId, actor: "user", action: "wallet.snapshot_updated", entity: "user_card", entityId: id });
}

export async function setRuleSelection(userId: string, id: string, ruleKey: string, categories: string[], confirmCycle: string | null) {
  const item = await getWalletItem(userId, id);
  const rule = item.card.rules.find((r) => r.key === ruleKey);
  if (!rule) throw new NotFoundError("Earning rule");
  const cats = [...new Set(categories.filter(isKnownCategory))];
  if ((rule.kind === "choice" || rule.kind === "top_category") && cats.some((c) => rule.choiceOptions.length && !rule.choiceOptions.includes(c))) throw new UserError("Pick from the categories this card offers.");
  const max = rule.kind === "rotating" ? 6 : rule.selectCount;
  const selections = { ...item.uc.selections, [ruleKey]: cats.slice(0, max) };
  const activations = { ...item.uc.activations };
  if (confirmCycle) activations[ruleKey] = confirmCycle; else delete activations[ruleKey];
  const db = await getDb();
  await db.update(s.userCards).set({ selections, activations }).where(eq(s.userCards.id, id));
  await audit({ userId, actor: "user", action: "wallet.category_selection_updated", entity: "user_card", entityId: id, meta: { ruleKey } });
}

/* ---------------------------- transactions ---------------------------- */

export async function addManualTransaction(userId: string, userCardId: string, t: { postedOn: string; merchant: string; category: string; amountCents: number }) {
  await ownedCard(userId, userCardId);
  if (!t.merchant.trim()) throw new UserError("Merchant is required.");
  assertNoCardNumber({ Merchant: t.merchant });
  if (!isKnownCategory(t.category)) throw new UserError("Pick a category from the list.");
  if (t.amountCents <= 0) throw new UserError("Amount must be greater than zero.");
  const db = await getDb();
  await db.insert(s.transactions).values({ userId, userCardId, postedOn: t.postedOn, merchant: t.merchant.trim(), merchantId: findMerchant(t.merchant)?.id ?? null, category: t.category, amountCents: t.amountCents, source: "manual" });
  await audit({ userId, actor: "user", action: "wallet.transaction_added", entity: "user_card", entityId: userCardId });
}

export async function deleteManualTransaction(userId: string, id: string) {
  const db = await getDb();
  const res = await db.delete(s.transactions).where(and(eq(s.transactions.id, id), eq(s.transactions.userId, userId), eq(s.transactions.source, "manual"))).returning({ id: s.transactions.id });
  if (!res.length) throw new NotFoundError("Transaction");
}

export async function listTransactions(userId: string, opts: { userCardId?: string; from?: string; to?: string; limit?: number } = {}) {
  const db = await getDb();
  return db.select().from(s.transactions).where(and(
    eq(s.transactions.userId, userId),
    opts.userCardId ? eq(s.transactions.userCardId, opts.userCardId) : undefined,
    opts.from ? gte(s.transactions.postedOn, opts.from) : undefined,
    opts.to ? lte(s.transactions.postedOn, opts.to) : undefined,
  )).orderBy(desc(s.transactions.postedOn), desc(s.transactions.createdAt)).limit(opts.limit ?? 5000);
}

/* --------------------------- recommendations -------------------------- */

type TxnRow = typeof s.transactions.$inferSelect;

/** Spend already counted against each capped rule in its current cap period, from transactions on file. */
export function capUsage(item: Pick<WalletItem, "card" | "uc">, txns: TxnRow[], date: string): Record<string, number> {
  const out: Record<string, number> = {};
  const capped = item.card.rules.filter((r) => r.capAmountCents != null && r.capPeriod);
  const groups = new Map<string, EarningRule[]>();
  for (const r of capped) groups.set(capKey(r), [...(groups.get(capKey(r)) ?? []), r]);
  for (const [key, rules] of groups) {
    const start = calendarStart(date, rules[0].capPeriod!);
    out[key] = txns.filter((t) => t.userCardId === item.uc.id && t.postedOn >= start && t.postedOn <= date && t.amountCents > 0)
      .filter((t) => rules.some((r) => ruleApplies(r, item.uc, { amountCents: t.amountCents, category: t.category, merchantId: t.merchantId, date: t.postedOn })))
      .reduce((sum, t) => sum + t.amountCents, 0);
  }
  return out;
}

/**
 * "Top category" cards (Citi Custom Cash) earn their bonus on whichever eligible category you spend most on
 * with that card each cycle. When you have not set it, use this card's spending this month (else the last 30 days).
 */
export function inferTopCategory(rule: EarningRule, cardId: string, txns: TxnRow[], date: string): string | null {
  const monthStart = `${date.slice(0, 7)}-01`;
  const d30 = new Date(Date.parse(`${date}T00:00:00Z`) - 30 * 86400000).toISOString().slice(0, 10);
  for (const from of [monthStart, d30]) {
    const totals = new Map<string, number>();
    for (const t of txns) {
      if (t.userCardId !== cardId || t.amountCents <= 0 || t.postedOn < from || t.postedOn > date) continue;
      const opt = rule.choiceOptions.find((o) => categoryCovers(o, t.category));
      if (opt) totals.set(opt, (totals.get(opt) ?? 0) + t.amountCents);
    }
    const top = [...totals.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top) return top[0];
  }
  return null;
}

export function toEngineCard(item: WalletItem, txns: TxnRow[], date: string, calendars: Record<string, Calendar> = {}): EngineCard {
  const cal = item.uc.catalogCardId ? calendars[item.uc.catalogCardId] : undefined;
  const rules = cal ? item.card.rules.map((r) => (r.kind === "rotating" ? { ...r, calendar: cal } : r)) : item.card.rules;
  const selections = { ...item.uc.selections };
  for (const r of item.card.rules) {
    if (r.kind !== "top_category" || selections[r.key]?.length) continue;
    const top = inferTopCategory(r, item.uc.id, txns, date);
    if (top) selections[r.key] = [top];
  }
  return { id: item.uc.id, name: item.displayName, issuerName: item.card.issuerName, program: item.program, cpp: item.cpp, active: item.uc.isActive, rules, selections, activations: item.uc.activations, capSpentCents: capUsage(item, txns, date) };
}

export async function engineInputs(userId: string, date: string) {
  const db = await getDb();
  const [wallet, settings, offerRows, calendars] = await Promise.all([getWallet(userId), getSettings(userId), db.select().from(s.offers).where(eq(s.offers.userId, userId)), rotatingCalendars()]);
  // Year to date for cap usage, plus the last 35 days so "top category" cards can look at last month in January.
  const ys = calendarStart(date, "year"), d35 = new Date(Date.parse(`${date}T00:00:00Z`) - 35 * 86400000).toISOString().slice(0, 10);
  const yearStart = ys < d35 ? ys : d35;
  const ids = wallet.map((w) => w.uc.id);
  const txns = ids.length ? await db.select().from(s.transactions).where(and(eq(s.transactions.userId, userId), inArray(s.transactions.userCardId, ids), gte(s.transactions.postedOn, yearStart))) : [];
  const cards = wallet.map((w) => toEngineCard(w, txns, date, calendars));
  const offers: EngineOffer[] = offerRows.map((o) => ({ id: o.id, cardId: o.userCardId, merchantId: o.merchantId, merchantName: o.merchant, rewardKind: o.rewardKind, rewardValue: o.rewardValue, maxRewardCents: o.maxRewardCents, minSpendCents: o.minSpendCents, expiresOn: o.expiresOn, status: o.status }));
  return { wallet, cards, offers, preference: settings.preference, settings };
}

/** Confirms the user activated a rotating bonus for a quarter (this quarter or the next one, ahead of time). */
export async function confirmActivation(userId: string, id: string, ruleKey: string, quarter: string, on = today()) {
  if (!/^\d{4}-Q[1-4]$/.test(quarter)) throw new UserError("Unknown quarter.");
  const uc = await ownedCard(userId, id);
  const db = await getDb();
  const activations = { ...uc.activations, [`${ruleKey}@${quarter}`]: quarter, ...(quarter === quarterOf(on) ? { [ruleKey]: quarter } : {}) };
  await db.update(s.userCards).set({ activations }).where(eq(s.userCards.id, id));
  await audit({ userId, actor: "user", action: "rotating.activated", entity: "user_card", entityId: id, meta: { quarter } });
}

export async function recommendFor(userId: string, purchase: Purchase) {
  const { wallet, cards, offers, preference } = await engineInputs(userId, purchase.date);
  return { wallet, result: recommend(cards, purchase, offers, preference) };
}
