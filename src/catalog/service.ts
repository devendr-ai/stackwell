import "server-only";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { getDb, schema, type DB, type Tx } from "@/db";
import type { Benefit, EarningRule, NormalizedCard, Program, Verification } from "@/domain/types";
import { audit } from "@/lib/audit";
import type { CatalogAdapter } from "./adapter";
import { BUILTIN_SOURCE_ID, builtinAdapter } from "./builtin";
import { fuermosiAdapter } from "./fuermosi";
import { PROGRAMS } from "./programs";

export const ADAPTERS: CatalogAdapter[] = [builtinAdapter, fuermosiAdapter];
export const adapterById = (id: string) => ADAPTERS.find((a) => a.info.id === id);

const s = schema;
const g = globalThis as unknown as { __stackwellCatalogSeed?: Promise<void> };

/** Idempotent first-boot setup: register sources and programs, publish the project-owned sample catalog. */
export function ensureCatalog(): Promise<void> {
  if (!g.__stackwellCatalogSeed) g.__stackwellCatalogSeed = seed().catch((e) => { g.__stackwellCatalogSeed = undefined; throw e; });
  return g.__stackwellCatalogSeed;
}

async function seed() {
  const db = await getDb();
  for (const a of ADAPTERS) {
    const row = { id: a.info.id, name: a.info.name, url: a.info.url, license: a.info.license, licenseStatus: a.info.licenseStatus, notes: a.info.notes, enabled: a.availability().enabled };
    await db.insert(s.catalogSources).values(row).onConflictDoUpdate({ target: s.catalogSources.id, set: row });
  }
  await upsertPrograms(db, PROGRAMS);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.catalogCards);
  const data = await builtinAdapter.fetch();
  if (n === 0) {
    for (const i of data.issuers) await db.insert(s.issuers).values(i).onConflictDoNothing();
    for (const c of data.cards) await publishCard(c, "Initial sample catalog", null);
  } else {
    // The built-in catalog is project-owned, so a newer review of it ships with the code. It only replaces a
    // published card that still comes from the built-in source and carries an older review date, which leaves
    // imports from other sources and later editor reviews untouched.
    const heads = await db.select({ id: s.catalogCards.id, sourceId: s.catalogCards.sourceId, lastReviewed: s.catalogCards.lastReviewed }).from(s.catalogCards);
    const byId = new Map(heads.map((h) => [h.id, h]));
    for (const c of data.cards) {
      const head = byId.get(c.id);
      if (!head) await publishCard(c, "Added to built-in catalog", null);
      else if (head.sourceId === BUILTIN_SOURCE_ID && c.lastReviewed && (head.lastReviewed ?? "") < c.lastReviewed) await publishCard(c, `Built-in catalog review of ${c.lastReviewed}`, null);
    }
  }
}

async function upsertPrograms(db: DB | Tx, programs: Program[]) {
  for (const p of programs) await db.insert(s.rewardPrograms).values(p).onConflictDoUpdate({ target: s.rewardPrograms.id, set: { name: p.name, kind: p.kind, unitLabel: p.unitLabel } });
}

/** Publish a card as a new version: replace head rows and append an immutable revision, atomically. */
export async function publishCard(card: NormalizedCard, summary: string, publishedBy: string | null): Promise<number> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    await tx.insert(s.issuers).values({ id: card.issuerId, name: card.issuerName }).onConflictDoNothing();
    const [head] = await tx.select({ version: s.catalogCards.version }).from(s.catalogCards).where(eq(s.catalogCards.id, card.id));
    const version = (head?.version ?? 0) + 1;
    const row = {
      id: card.id, issuerId: card.issuerId, programId: card.programId, name: card.name, network: card.network, variant: card.variant,
      annualFeeCents: card.annualFeeCents, feeWaivedFirstYear: card.feeWaivedFirstYear, foreignTxFee: card.foreignTxFee ?? null, status: card.status,
      version, sourceId: card.sourceId, sourceUrl: card.sourceUrl ?? null, verification: card.verification, lastReviewed: card.lastReviewed ?? null, publishedAt: new Date(),
    };
    await tx.insert(s.catalogCards).values(row).onConflictDoUpdate({ target: s.catalogCards.id, set: row });
    await tx.delete(s.earningRules).where(eq(s.earningRules.cardId, card.id));
    await tx.delete(s.catalogBenefits).where(eq(s.catalogBenefits.cardId, card.id));
    await tx.delete(s.welcomeOffers).where(eq(s.welcomeOffers.cardId, card.id));
    if (card.rules.length) await tx.insert(s.earningRules).values(card.rules.map((r) => ({
      id: `${card.id}:${r.key}`, cardId: card.id, key: r.key, kind: r.kind, multiplier: r.multiplier, categories: r.categories, merchants: r.merchants, choiceOptions: r.choiceOptions, selectCount: r.selectCount,
      channel: r.channel, capAmountCents: r.capAmountCents ?? null, capPeriod: r.capPeriod ?? null, capGroup: r.capGroup ?? null, requiresActivation: r.requiresActivation, cycle: r.cycle ?? null, terms: r.terms ?? null, exclusions: r.exclusions,
      effectiveFrom: r.effectiveFrom ?? null, effectiveTo: r.effectiveTo ?? null, sourceId: r.sourceId, sourceUrl: r.sourceUrl ?? null, verification: r.verification, lastReviewed: r.lastReviewed ?? null,
    })));
    if (card.benefits.length) await tx.insert(s.catalogBenefits).values(card.benefits.map((b) => ({
      id: `${card.id}:${b.key}`, cardId: card.id, key: b.key, name: b.name, description: b.description ?? null, type: b.type, category: b.category, amountCents: b.amountCents ?? null,
      periodUnit: b.periodUnit ?? null, periodCount: b.periodCount, anchor: b.anchor ?? null, isOneTime: b.isOneTime, requiresEnrollment: b.requiresEnrollment, eligibility: b.eligibility ?? null, terms: b.terms ?? null,
      effectiveFrom: b.effectiveFrom ?? null, effectiveTo: b.effectiveTo ?? null, sourceId: b.sourceId, sourceUrl: b.sourceUrl ?? null, verification: b.verification, lastReviewed: b.lastReviewed ?? null,
    })));
    if (card.welcomeOffers.length) await tx.insert(s.welcomeOffers).values(card.welcomeOffers.map((w, i) => ({
      id: `${card.id}:w${i}`, cardId: card.id, description: w.description, bonusAmount: w.bonusAmount, bonusUnit: w.bonusUnit, spendRequiredCents: w.spendRequiredCents ?? null, windowMonths: w.windowMonths ?? null, expiresOn: w.expiresOn ?? null,
      sourceId: w.sourceId, sourceUrl: w.sourceUrl ?? null, verification: w.verification, lastReviewed: w.lastReviewed ?? null,
    })));
    await tx.insert(s.catalogRevisions).values({ cardId: card.id, version, snapshot: card, summary, sourceId: card.sourceId, publishedBy });
    return version;
  });
}

type RuleRow = typeof s.earningRules.$inferSelect;
type BenefitRow = typeof s.catalogBenefits.$inferSelect;
const ruleFromRow = (r: RuleRow): EarningRule => ({
  key: r.key, kind: r.kind, multiplier: r.multiplier, categories: r.categories, merchants: r.merchants, choiceOptions: r.choiceOptions, selectCount: r.selectCount, channel: r.channel,
  capAmountCents: r.capAmountCents, capPeriod: r.capPeriod, capGroup: r.capGroup, requiresActivation: r.requiresActivation, cycle: r.cycle, terms: r.terms, exclusions: r.exclusions,
  effectiveFrom: r.effectiveFrom, effectiveTo: r.effectiveTo, sourceId: r.sourceId, sourceUrl: r.sourceUrl, verification: r.verification, lastReviewed: r.lastReviewed,
});
const benefitFromRow = (b: BenefitRow): Benefit => ({
  key: b.key, name: b.name, description: b.description, type: b.type, category: b.category, amountCents: b.amountCents, periodUnit: b.periodUnit, periodCount: b.periodCount, anchor: b.anchor,
  isOneTime: b.isOneTime, requiresEnrollment: b.requiresEnrollment, eligibility: b.eligibility, terms: b.terms,
  effectiveFrom: b.effectiveFrom, effectiveTo: b.effectiveTo, sourceId: b.sourceId, sourceUrl: b.sourceUrl, verification: b.verification, lastReviewed: b.lastReviewed,
});

export type CatalogCard = NormalizedCard & { version: number; publishedAt: Date };

/** Load full normalized cards from head tables. Pass ids to limit; omit for the whole catalog. */
export async function loadCards(ids?: string[]): Promise<CatalogCard[]> {
  await ensureCatalog();
  if (ids && ids.length === 0) return [];
  const db = await getDb();
  const heads = await db.select({ c: s.catalogCards, issuerName: s.issuers.name }).from(s.catalogCards).innerJoin(s.issuers, eq(s.issuers.id, s.catalogCards.issuerId))
    .where(ids ? inArray(s.catalogCards.id, ids) : undefined).orderBy(s.issuers.name, s.catalogCards.name);
  if (!heads.length) return [];
  const cardIds = heads.map((h) => h.c.id);
  const [rules, benefits, offers] = await Promise.all([
    db.select().from(s.earningRules).where(inArray(s.earningRules.cardId, cardIds)),
    db.select().from(s.catalogBenefits).where(inArray(s.catalogBenefits.cardId, cardIds)),
    db.select().from(s.welcomeOffers).where(inArray(s.welcomeOffers.cardId, cardIds)),
  ]);
  return heads.map(({ c, issuerName }) => ({
    id: c.id, issuerId: c.issuerId, issuerName, programId: c.programId, name: c.name, network: c.network, variant: c.variant, annualFeeCents: c.annualFeeCents, feeWaivedFirstYear: c.feeWaivedFirstYear,
    foreignTxFee: c.foreignTxFee, status: c.status, sourceId: c.sourceId, sourceUrl: c.sourceUrl, verification: c.verification, lastReviewed: c.lastReviewed, version: c.version, publishedAt: c.publishedAt,
    rules: rules.filter((r) => r.cardId === c.id).map(ruleFromRow).sort((a, b) => b.multiplier - a.multiplier),
    benefits: benefits.filter((b) => b.cardId === c.id).map(benefitFromRow),
    welcomeOffers: offers.filter((o) => o.cardId === c.id).map((w) => ({ description: w.description, bonusAmount: w.bonusAmount, bonusUnit: w.bonusUnit, spendRequiredCents: w.spendRequiredCents, windowMonths: w.windowMonths, expiresOn: w.expiresOn, sourceId: w.sourceId, sourceUrl: w.sourceUrl, verification: w.verification, lastReviewed: w.lastReviewed })),
  }));
}

export async function searchCatalog(query: string, limit = 40) {
  await ensureCatalog();
  const db = await getDb();
  const q = query.trim();
  const like = `%${q.replace(/[%_]/g, "")}%`;
  return db.select({ id: s.catalogCards.id, name: s.catalogCards.name, issuerName: s.issuers.name, annualFeeCents: s.catalogCards.annualFeeCents, programId: s.catalogCards.programId, status: s.catalogCards.status, verification: s.catalogCards.verification, network: s.catalogCards.network })
    .from(s.catalogCards).innerJoin(s.issuers, eq(s.issuers.id, s.catalogCards.issuerId))
    .where(q ? or(ilike(s.catalogCards.name, like), ilike(s.issuers.name, like)) : undefined)
    .orderBy(s.issuers.name, s.catalogCards.name).limit(limit);
}

export async function loadPrograms(): Promise<Program[]> {
  await ensureCatalog();
  const db = await getDb();
  return db.select().from(s.rewardPrograms).orderBy(s.rewardPrograms.name);
}

export async function listSources() {
  await ensureCatalog();
  const db = await getDb();
  const rows = await db.select().from(s.catalogSources);
  return rows.map((r) => ({ ...r, availability: adapterById(r.id)?.availability() ?? { enabled: false, reason: "No adapter installed." } }));
}

/* ------------------------------ diffing ------------------------------ */

const money = (c: number | null | undefined) => (c == null ? "none" : `$${(c / 100).toFixed(0)}`);

/** Human-readable differences between the published card and a proposal. */
export function diffCards(current: NormalizedCard | null, next: NormalizedCard): string[] {
  if (!current) return [`New card: ${next.issuerName} ${next.name} (${money(next.annualFeeCents)} annual fee, ${next.rules.length} earning rules, ${next.benefits.length} benefits)`];
  const out: string[] = [];
  if (current.name !== next.name) out.push(`Name: "${current.name}" → "${next.name}"`);
  if (current.annualFeeCents !== next.annualFeeCents) out.push(`Annual fee: ${money(current.annualFeeCents)} → ${money(next.annualFeeCents)}`);
  if (current.status !== next.status) out.push(`Status: ${current.status} → ${next.status}`);
  if (current.programId !== next.programId) out.push(`Rewards program: ${current.programId} → ${next.programId}`);
  const sig = (r: EarningRule) => `${r.multiplier}x ${r.kind} [${[...r.categories, ...r.merchants, ...r.choiceOptions].sort().join(", ") || "all purchases"}]${r.channel === "issuer_portal" ? " via portal" : ""}${r.capAmountCents != null ? ` cap ${money(r.capAmountCents)}/${r.capPeriod}` : ""}`;
  const cur = new Set(current.rules.map(sig));
  const nxt = new Set(next.rules.map(sig));
  for (const r of nxt) if (!cur.has(r)) out.push(`Earning rule added: ${r}`);
  for (const r of cur) if (!nxt.has(r)) out.push(`Earning rule removed: ${r}`);
  const bsig = (b: Benefit) => `${b.name} (${money(b.amountCents)}${b.periodUnit ? ` per ${b.periodUnit}` : ""})`;
  const curB = new Set(current.benefits.map(bsig));
  const nxtB = new Set(next.benefits.map(bsig));
  for (const b of nxtB) if (!curB.has(b)) out.push(`Benefit added: ${b}`);
  for (const b of curB) if (!nxtB.has(b)) out.push(`Benefit removed: ${b}`);
  const w = (c: NormalizedCard) => c.welcomeOffers.map((o) => o.description).sort().join(" | ") || "none";
  if (w(current) !== w(next)) out.push(`Welcome offer: ${w(current)} → ${w(next)}`);
  return out;
}

const RANK: Record<Verification, number> = { verified: 4, community: 2, unverified: 1, flagged: 0, expired: 0 };

/** Reasons an editor should look closely before approving. */
export function findConflicts(current: NormalizedCard | null, next: NormalizedCard): string[] {
  if (!current) return [];
  const out: string[] = [];
  if (current.sourceId !== next.sourceId) out.push(`Published version comes from a different source (${current.sourceId}). Approving replaces it with data from ${next.sourceId}.`);
  if (RANK[current.verification] > RANK[next.verification]) out.push(`Published version is "${current.verification}" but the proposal is only "${next.verification}".`);
  if (current.lastReviewed && next.lastReviewed && next.lastReviewed < current.lastReviewed) out.push(`Proposal was reviewed ${next.lastReviewed}, older than the published version (${current.lastReviewed}).`);
  if (current.annualFeeCents !== next.annualFeeCents) out.push("Annual fee differs between sources — confirm against the issuer's current terms.");
  return out;
}

/* ---------------------------- review queue ---------------------------- */

/** Fetch from a source and queue every difference for review. Nothing is published here. */
export async function runImport(sourceId: string, adminId: string | null) {
  const adapter = adapterById(sourceId);
  if (!adapter) throw new Error(`Unknown catalog source: ${sourceId}`);
  const data = await adapter.fetch(); // throws CatalogSourceDisabledError when the license gate is closed
  const db = await getDb();
  await upsertPrograms(db, data.programs);
  const existing = new Map((await loadCards()).map((c) => [c.id, c]));
  const pending = new Set((await db.select({ cardId: s.changeRequests.cardId }).from(s.changeRequests).where(and(eq(s.changeRequests.status, "pending"), eq(s.changeRequests.sourceId, sourceId)))).map((r) => r.cardId));
  let queued = 0, unchanged = 0, skipped = 0;
  for (const card of data.cards) {
    const current = existing.get(card.id) ?? null;
    const changes = diffCards(current, card);
    if (changes.length === 0) { unchanged++; continue; }
    if (pending.has(card.id)) { skipped++; continue; }
    await db.insert(s.changeRequests).values({ kind: "import", sourceId, cardId: card.id, proposed: card, changes, conflicts: findConflicts(current, card), submittedBy: adminId });
    queued++;
  }
  await db.update(s.catalogSources).set({ lastImportAt: new Date() }).where(eq(s.catalogSources.id, sourceId));
  await audit({ userId: adminId, actor: adminId ? "admin" : "system", action: "catalog.import_run", entity: "catalog_source", entityId: sourceId, meta: { queued, unchanged, skipped, warnings: data.warnings.length, revision: data.revision } });
  return { queued, unchanged, skipped, warnings: data.warnings };
}

export async function submitCorrection(userId: string, cardId: string, note: string) {
  const text = note.trim();
  if (text.length < 10) throw new Error("Describe what is wrong and, if you can, where the correct terms are published.");
  const db = await getDb();
  const [card] = await db.select({ id: s.catalogCards.id }).from(s.catalogCards).where(eq(s.catalogCards.id, cardId));
  if (!card) throw new Error("Card not found.");
  await db.insert(s.changeRequests).values({ kind: "correction", sourceId: "user-report", cardId, proposed: null, note: text.slice(0, 2000), changes: [], conflicts: [], submittedBy: userId });
  await audit({ userId, actor: "user", action: "catalog.correction_submitted", entity: "catalog_card", entityId: cardId });
}

export async function listChangeRequests(status: "pending" | "approved" | "rejected" = "pending", limit = 100) {
  const db = await getDb();
  return db.select().from(s.changeRequests).where(eq(s.changeRequests.status, status)).orderBy(desc(s.changeRequests.createdAt)).limit(limit);
}

export async function reviewChangeRequest(id: string, adminId: string, decision: "approve" | "reject", note?: string) {
  const db = await getDb();
  const [cr] = await db.select().from(s.changeRequests).where(eq(s.changeRequests.id, id));
  if (!cr || cr.status !== "pending") throw new Error("Change request is not pending.");
  let version: number | null = null;
  if (decision === "approve" && cr.proposed) version = await publishCard(cr.proposed, `Import from ${cr.sourceId}: ${cr.changes.slice(0, 3).join("; ")}`.slice(0, 500), adminId);
  await db.update(s.changeRequests).set({ status: decision === "approve" ? "approved" : "rejected", reviewedBy: adminId, reviewedAt: new Date(), reviewNote: note?.slice(0, 1000) ?? null }).where(eq(s.changeRequests.id, id));
  await audit({ userId: adminId, actor: "admin", action: `catalog.change_${decision === "approve" ? "approved" : "rejected"}`, entity: "catalog_card", entityId: cr.cardId, meta: { changeRequestId: id, version } });
  return { version };
}

export interface CardEdit {
  annualFeeCents: number;
  status: NormalizedCard["status"];
  verification: Verification;
  lastReviewed: string | null;
  sourceUrl: string | null;
  rules: Record<string, { multiplier: number; verification: Verification }>;
  benefits: Record<string, { amountCents: number | null; verification: Verification }>;
  summary: string;
}

/** Editor path: apply reviewed corrections to a card and publish them as a new version. */
export async function editAndPublish(cardId: string, edit: CardEdit, adminId: string) {
  const [current] = await loadCards([cardId]);
  if (!current) throw new Error("Card not found.");
  if (edit.summary.trim().length < 5) throw new Error("Add a short change summary so the revision history stays readable.");
  const { version: _v, publishedAt: _p, ...plain } = current;
  void _v; void _p;
  const next: NormalizedCard = {
    ...plain, annualFeeCents: edit.annualFeeCents, status: edit.status, verification: edit.verification, lastReviewed: edit.lastReviewed, sourceUrl: edit.sourceUrl,
    rules: current.rules.map((r) => (edit.rules[r.key] ? { ...r, ...edit.rules[r.key], lastReviewed: edit.lastReviewed ?? r.lastReviewed } : r)),
    benefits: current.benefits.map((b) => (edit.benefits[b.key] ? { ...b, ...edit.benefits[b.key], lastReviewed: edit.lastReviewed ?? b.lastReviewed } : b)),
  };
  const version = await publishCard(next, edit.summary.trim().slice(0, 500), adminId);
  await audit({ userId: adminId, actor: "admin", action: "catalog.card_published", entity: "catalog_card", entityId: cardId, meta: { version, summary: edit.summary.trim().slice(0, 200) } });
  return version;
}

export async function cardRevisions(cardId: string) {
  const db = await getDb();
  return db.select({ version: s.catalogRevisions.version, summary: s.catalogRevisions.summary, sourceId: s.catalogRevisions.sourceId, publishedAt: s.catalogRevisions.publishedAt }).from(s.catalogRevisions).where(eq(s.catalogRevisions.cardId, cardId)).orderBy(desc(s.catalogRevisions.version));
}

export { BUILTIN_SOURCE_ID };
