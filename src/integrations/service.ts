import "server-only";
import { reconcileOffers } from "@/services/offer-track";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { loadCards } from "@/catalog/service";
import { buildCustomCard, identifyCard } from "@/services/wallet";
import { addDays, today } from "@/domain/dates";
import { audit } from "@/lib/audit";
import { decrypt, encrypt } from "@/lib/crypto";
import { NotFoundError, UserError } from "@/lib/errors";
import { notify } from "@/notifications/service";
import { plaidAllowedFor, plaidProvider } from "./plaid";
import { sandboxProvider } from "./sandbox";
import { ProviderError, type DiscoveredAccount, type FinancialDataProvider, type Scope } from "./types";

const s = schema;
export type ConnectionRow = typeof s.connections.$inferSelect;

export const PROVIDERS: FinancialDataProvider[] = [sandboxProvider, plaidProvider];
export const providerById = (id: string) => PROVIDERS.find((p) => p.info.id === id);

const STALE_HOURS = 36;
export type Health = "healthy" | "stale" | "error" | "reauth_required" | "revoked" | "never_synced";

export function connectionHealth(c: Pick<ConnectionRow, "status" | "lastSuccessAt">, now = new Date()): Health {
  if (c.status === "revoked") return "revoked";
  if (c.status === "reauth_required") return "reauth_required";
  if (c.status === "error") return "error";
  if (!c.lastSuccessAt) return "never_synced";
  return now.getTime() - c.lastSuccessAt.getTime() > STALE_HOURS * 3600_000 ? "stale" : "healthy";
}

/** Connections without the encrypted token column, safe to hand to UI code. */
export async function listConnections(userId: string) {
  const db = await getDb();
  const rows = await db.select().from(s.connections).where(eq(s.connections.userId, userId)).orderBy(desc(s.connections.createdAt));
  return rows.map(({ accessTokenEnc: _t, ...c }) => { void _t; return { ...c, health: connectionHealth(c), provider: providerById(c.providerId)?.info ?? null }; });
}

async function ownedConnection(userId: string, id: string) {
  const db = await getDb();
  const [row] = await db.select().from(s.connections).where(and(eq(s.connections.id, id), eq(s.connections.userId, userId)));
  if (!row) throw new NotFoundError("Connection");
  return row;
}

export async function connect(userId: string, providerId: string, institutionId: string, scopes: Scope[]) {
  const provider = providerById(providerId);
  if (!provider) throw new NotFoundError("Provider");
  if (provider.info.status !== "available") throw new UserError(`${provider.info.name} is not available yet: ${provider.info.statusNote}`);
  const granted = [...new Set(scopes)].filter((x) => provider.info.capabilities.includes(x));
  if (!granted.includes("accounts")) throw new UserError("Account list access is required to match accounts to your cards.");
  const { accessToken, institutionName } = await provider.connect(institutionId, granted);
  const db = await getDb();
  const [conn] = await db.insert(s.connections).values({ userId, providerId, institutionId, institutionName, scopes: granted, consentedAt: new Date(), accessTokenEnc: encrypt(accessToken) }).returning();
  await audit({ userId, actor: "user", action: "connection.consent_granted", entity: "connection", entityId: conn.id, meta: { providerId, institutionName, scopes: granted, kind: provider.info.kind } });

  const { added } = await attachAccounts(userId, conn.id, provider, await provider.discoverAccounts(accessToken), institutionName);
  const first = await syncConnection(conn.id, "connect");
  return { connectionId: conn.id, accountsAdded: added, firstSync: first };
}

const words = (s: string) => s.toLowerCase().replace(/[®™℠]/g, "").split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w));
const STOP = new Set(["card", "credit", "the", "visa", "mastercard", "signature", "infinite", "world", "elite", "rewards", "account", "from", "by"]);
const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Best catalog card for a bank account name, preferring the institution's own cards. Null unless one clearly wins. */
/** Catalog cards issued by the bank with this (loosely written) name. */
export function issuerCards<T extends { issuerName: string }>(institutionName: string, catalog: T[]): T[] {
  const inst = compact(institutionName);
  return catalog.filter((c) => { const i = compact(c.issuerName); return inst.startsWith(i) || i.startsWith(inst); });
}

/** Banks sometimes report only the points program ("Ultimate Rewards®"). Narrow choices to that program's cards. */
const PROGRAM_HINTS: [RegExp, string][] = [[/ultimate\s*rewards/i, "chase_ur"], [/membership\s*rewards/i, "amex_mr"], [/thank\s*you/i, "citi_ty"]];
export function narrowByProgram<T extends { programId: string; variant?: string }>(reportedName: string, options: T[]): T[] {
  const program = PROGRAM_HINTS.find(([re]) => re.test(reportedName))?.[1];
  let out = program ? options.filter((o) => o.programId === program) : options;
  if (!out.length) out = options;
  // Personal cards first unless the bank's name says business.
  const personal = /business|\bink\b/i.test(reportedName) ? [] : out.filter((o) => o.variant !== "business");
  return personal.length ? personal : out;
}

export function matchCatalogCard(accountName: string, institutionName: string, catalog: { id: string; name: string; issuerName: string }[]): string | null {
  const mineOnly = issuerCards(institutionName, catalog);
  const pool = mineOnly.length ? mineOnly : catalog;
  const want = new Set(words(accountName));
  const scored = pool.map((c) => {
    const issuerWords = new Set(words(c.issuerName));
    const own = words(c.name).filter((w) => !issuerWords.has(w));
    // Words in common, with a small penalty for extra words so "World of Hyatt" beats "World of Hyatt Business".
    return { id: c.id, score: own.filter((w) => want.has(w)).length - 0.01 * own.filter((w) => !want.has(w)).length, hits: own.filter((w) => want.has(w)).length };
  }).sort((a, b) => b.score - a.score);
  return scored[0] && scored[0].hits > 0 && scored[0].score > (scored[1]?.score ?? -Infinity) ? scored[0].id : null;
}

/**
 * Put a connection's accounts into the wallet. Each account, in order of preference:
 *   1. links to a card already in the wallet with the same last 4 digits (so manual cards are not duplicated),
 *   2. becomes the catalog card it names,
 *   3. becomes a placeholder card the user then identifies on its card page.
 */
async function attachAccounts(userId: string, connectionId: string, provider: FinancialDataProvider, accounts: DiscoveredAccount[], institutionName: string) {
  const db = await getDb();
  const catalog = await loadCards();
  const dataSource = provider.info.kind === "sandbox" ? ("sandbox" as const) : ("provider" as const);
  const mine = await db.select().from(s.userCards).where(eq(s.userCards.userId, userId));
  let added = 0, linked = 0;
  for (const a of accounts) {
    const last4 = a.mask && /^\d{4}$/.test(a.mask) ? a.mask : null;
    if (mine.some((c) => c.connectionId === connectionId && c.externalAccountId === a.externalId)) continue;
    const existing = last4 ? mine.find((c) => c.last4 === last4 && (!c.connectionId || c.connectionId === connectionId)) : undefined;
    if (existing) {
      await db.update(s.userCards).set({ connectionId, externalAccountId: a.externalId, dataSource }).where(eq(s.userCards.id, existing.id));
      existing.connectionId = connectionId;
      linked++;
      continue;
    }
    const catalogId = a.suggestedCatalogId && catalog.some((c) => c.id === a.suggestedCatalogId) ? a.suggestedCatalogId : provider.info.kind === "sandbox" ? null : matchCatalogCard(a.name, institutionName, catalog);
    if (!catalogId && provider.info.kind === "sandbox") continue;
    const placeholder = catalogId ? null : { ...buildCustomCard({ name: a.name, issuerName: institutionName, programId: "cash", annualFeeCents: 0, network: "Other", baseRate: 1, bonuses: [] }), verification: "unverified" as const };
    await db.insert(s.userCards).values({ userId, catalogCardId: catalogId, custom: placeholder, last4, dataSource, connectionId, externalAccountId: a.externalId });
    added++;
  }
  await audit({ userId, actor: "system", action: "connection.accounts_discovered", entity: "connection", entityId: connectionId, meta: { found: accounts.length, added, linked } });
  return { added, linked };
}

/**
 * Try again to name synced cards that are still placeholders, so improvements to matching (or a bank later
 * reporting a clearer account name) fix them without the user doing anything. Never guesses: a card stays a
 * placeholder unless one catalog card clearly matches.
 */
export async function autoIdentifyPlaceholders(userId: string): Promise<number> {
  const db = await getDb();
  const rows = await db.select({ uc: s.userCards, institutionName: s.connections.institutionName }).from(s.userCards)
    .innerJoin(s.connections, eq(s.connections.id, s.userCards.connectionId)).where(eq(s.userCards.userId, userId));
  const pending = rows.filter((r) => r.uc.custom && r.uc.custom.sourceId === "user-custom" && r.uc.custom.verification === "unverified");
  if (!pending.length) return 0;
  const catalog = await loadCards();
  let fixed = 0;
  for (const r of pending) {
    const id = matchCatalogCard(r.uc.custom!.name, r.institutionName, catalog);
    if (id) { await identifyCard(userId, r.uc.id, id); fixed++; }
  }
  return fixed;
}

/* --------------------------------- Plaid -------------------------------- */

function assertPlaidAllowed(email: string) {
  if (plaidProvider.info.status !== "available") throw new UserError("Plaid is not set up in this deployment.");
  if (!plaidAllowedFor(email)) throw new UserError("Bank connections through Plaid are limited to the site owner's account.");
}

/** Link token for a new connection, or for update mode (re-login) when connectionId is given. */
export async function plaidLinkToken(user: { id: string; email: string }, scopes: Scope[], connectionId?: string) {
  assertPlaidAllowed(user.email);
  if (connectionId) {
    const conn = await ownedConnection(user.id, connectionId);
    if (conn.providerId !== "plaid" || !conn.accessTokenEnc) throw new UserError("This connection cannot be renewed. Connect the bank again.");
    return plaidProvider.linkToken(user.id, conn.scopes as Scope[], decrypt(conn.accessTokenEnc));
  }
  const granted = [...new Set(scopes)].filter((x) => plaidProvider.info.capabilities.includes(x));
  if (!granted.includes("accounts")) throw new UserError("Account list access is required to match accounts to your cards.");
  return plaidProvider.linkToken(user.id, granted);
}

/** Finish Plaid Link: exchange the one-time token, record consent, add cards, run the first sync. */
export async function completePlaidLink(user: { id: string; email: string }, publicToken: string, scopes: Scope[]) {
  assertPlaidAllowed(user.email);
  const granted = [...new Set(scopes)].filter((x) => plaidProvider.info.capabilities.includes(x));
  if (!granted.includes("accounts")) throw new UserError("Account list access is required to match accounts to your cards.");
  const { accessToken, institutionId, institutionName } = await plaidProvider.exchange(publicToken);
  const db = await getDb();
  // Linking a bank that is already connected replaces the old link instead of duplicating its cards.
  // Plaid issues new account and transaction ids for the new link, so the old synced transactions are dropped and re-synced.
  const [prior] = (await db.select().from(s.connections).where(and(eq(s.connections.userId, user.id), eq(s.connections.providerId, "plaid"), eq(s.connections.institutionId, institutionId))))
    .filter((c) => c.status !== "revoked");
  let conn: ConnectionRow;
  if (prior) {
    if (prior.accessTokenEnc) await plaidProvider.revoke(decrypt(prior.accessTokenEnc)).catch(() => undefined);
    const cardIds = (await db.select({ id: s.userCards.id }).from(s.userCards).where(eq(s.userCards.connectionId, prior.id))).map((c) => c.id);
    if (cardIds.length) await db.delete(s.transactions).where(and(inArray(s.transactions.userCardId, cardIds), eq(s.transactions.source, "provider")));
    [conn] = await db.update(s.connections).set({ institutionName, scopes: granted, consentedAt: new Date(), accessTokenEnc: encrypt(accessToken), status: "active", lastError: null, failureCount: 0, syncCursor: null }).where(eq(s.connections.id, prior.id)).returning();
  } else {
    [conn] = await db.insert(s.connections).values({ userId: user.id, providerId: "plaid", institutionId, institutionName, scopes: granted, consentedAt: new Date(), accessTokenEnc: encrypt(accessToken) }).returning();
  }
  await audit({ userId: user.id, actor: "user", action: "connection.consent_granted", entity: "connection", entityId: conn.id, meta: { providerId: "plaid", institutionName, scopes: granted, kind: "live" } });
  const { added, linked } = await attachAccounts(user.id, conn.id, plaidProvider, await plaidProvider.discoverAccounts(accessToken), institutionName);
  const first = await syncConnection(conn.id, "connect");
  return { connectionId: conn.id, institutionName, accountsAdded: added, accountsLinked: linked, firstSync: first };
}

/** After the user re-logs in through Link update mode. The access token is unchanged, so only the state is reset. */
export async function completePlaidUpdate(user: { id: string; email: string }, connectionId: string) {
  assertPlaidAllowed(user.email);
  const conn = await ownedConnection(user.id, connectionId);
  if (conn.providerId !== "plaid" || conn.status === "revoked") throw new UserError("This connection cannot be renewed. Connect the bank again.");
  const db = await getDb();
  await db.update(s.connections).set({ status: "active", lastError: null, failureCount: 0, consentedAt: new Date() }).where(eq(s.connections.id, connectionId));
  await audit({ userId: user.id, actor: "user", action: "connection.consent_renewed", entity: "connection", entityId: connectionId, meta: { providerId: "plaid" } });
  return syncConnection(connectionId, "manual");
}

export interface SyncOutcome { ok: boolean; retryable: boolean; error?: string; stats: Record<string, number> }

/**
 * Pull fresh data for one connection. Idempotent: re-running never duplicates rows.
 * On any failure nothing already stored is modified — the wallet simply stays at its last good snapshot
 * and the connection is marked so the UI can show the data as stale.
 */
export async function syncConnection(connectionId: string, trigger: "manual" | "scheduled" | "connect"): Promise<SyncOutcome> {
  const db = await getDb();
  const [conn] = await db.select().from(s.connections).where(eq(s.connections.id, connectionId));
  if (!conn) return { ok: false, retryable: false, error: "Connection no longer exists.", stats: {} };
  if (conn.status === "revoked" || !conn.accessTokenEnc) return { ok: false, retryable: false, error: "Connection is revoked.", stats: {} };
  const provider = providerById(conn.providerId);
  const startedAt = new Date();
  const stats: Record<string, number> = { snapshots: 0, transactionsAdded: 0, offersAdded: 0, offersUpdated: 0 };
  const has = (x: Scope) => conn.scopes.includes(x);
  try {
    if (!provider) throw new ProviderError("NOT_CONFIGURED", "Provider adapter is not installed.");
    const token = decrypt(conn.accessTokenEnc);
    const cards = await db.select().from(s.userCards).where(and(eq(s.userCards.connectionId, conn.id), isNotNull(s.userCards.externalAccountId)));
    const byExternal = new Map(cards.map((c) => [c.externalAccountId!, c]));

    // Fetch everything first; write only after all provider calls for this sync have succeeded.
    const snapshots = has("balances") || has("rewards") ? await provider.fetchSnapshots(token) : [];
    const since = conn.lastSuccessAt ? addDays(conn.lastSuccessAt.toISOString().slice(0, 10), -7) : addDays(today(), -120);
    const page = has("transactions") && provider === plaidProvider ? await plaidProvider.syncTransactions(token, conn.syncCursor) : null;
    const txns = page ? page.added : has("transactions") ? await provider.fetchTransactions(token, since) : [];
    const offers = has("offers_read") && provider.fetchOffers ? await provider.fetchOffers(token) : [];
    const source = provider.info.kind === "sandbox" ? ("sandbox" as const) : ("provider" as const);
    const now = new Date();

    await db.transaction(async (tx) => {
      for (const snap of snapshots) {
        const card = byExternal.get(snap.externalId);
        if (!card) continue;
        await tx.update(s.userCards).set({
          ...(has("balances") ? { creditLimitCents: snap.creditLimitCents, balanceCents: snap.balanceCents, statementBalanceCents: snap.statementBalanceCents, minimumPaymentCents: snap.minimumPaymentCents, dueDate: snap.dueDate, autopay: snap.autopay } : {}),
          ...(has("rewards") ? { rewardBalance: snap.rewardBalance } : {}),
          lastSyncedAt: now, snapshotUpdatedAt: now,
        }).where(eq(s.userCards.id, card.id));
        stats.snapshots++;
      }
      for (const t of txns) {
        const card = byExternal.get(t.accountExternalId);
        if (!card) continue;
        const res = await tx.insert(s.transactions).values({ userId: conn.userId, userCardId: card.id, externalId: t.externalId, postedOn: t.postedOn, merchant: t.merchant, merchantId: t.merchantId, category: t.category, amountCents: t.amountCents, source })
          .onConflictDoNothing({ target: [s.transactions.userCardId, s.transactions.externalId] }).returning({ id: s.transactions.id });
        stats.transactionsAdded += res.length;
      }
      if (page) {
        const ids = cards.map((c) => c.id);
        for (const t of page.modified) {
          const card = byExternal.get(t.accountExternalId);
          if (!card) continue;
          await tx.update(s.transactions).set({ postedOn: t.postedOn, merchant: t.merchant, merchantId: t.merchantId, category: t.category, amountCents: t.amountCents })
            .where(and(eq(s.transactions.userCardId, card.id), eq(s.transactions.externalId, t.externalId)));
        }
        if (page.removed.length && ids.length) await tx.delete(s.transactions).where(and(inArray(s.transactions.userCardId, ids), inArray(s.transactions.externalId, page.removed)));
        stats.transactionsRemoved = page.removed.length;
        // An annual fee charge marks the renewal date. A date the user typed in wins over the bank's.
        for (const f of page.annualFees) {
          const card = byExternal.get(f.accountExternalId);
          if (!card || card.feeRenewsSource === "manual" || (card.feeRenewsOn && card.feeRenewsOn >= f.date)) continue;
          await tx.update(s.userCards).set({ feeRenewsOn: f.date, feeRenewsSource: "bank" }).where(eq(s.userCards.id, card.id));
          card.feeRenewsOn = f.date;
          stats.renewalDatesFound = (stats.renewalDatesFound ?? 0) + 1;
        }
      }
      for (const o of offers) {
        const card = byExternal.get(o.accountExternalId);
        if (!card) continue;
        const [existing] = await tx.select().from(s.offers).where(and(eq(s.offers.userCardId, card.id), eq(s.offers.externalId, o.externalId)));
        if (!existing) {
          await tx.insert(s.offers).values({ userId: conn.userId, userCardId: card.id, merchant: o.merchant, rewardKind: o.rewardKind, rewardValue: o.rewardValue, maxRewardCents: o.maxRewardCents, minSpendCents: o.minSpendCents, expiresOn: o.expiresOn, terms: o.terms, status: o.activated ? "activated" : "available", source, externalId: o.externalId });
          stats.offersAdded++;
        } else {
          // Refresh terms from the provider but never overwrite what the user did (used, favorite, reminders).
          await tx.update(s.offers).set({ rewardValue: o.rewardValue, maxRewardCents: o.maxRewardCents, minSpendCents: o.minSpendCents, expiresOn: o.expiresOn, terms: o.terms, status: existing.status === "used" ? "used" : o.activated ? "activated" : existing.status }).where(eq(s.offers.id, existing.id));
          stats.offersUpdated++;
        }
      }
      await tx.update(s.connections).set({ status: "active", lastSyncAt: now, lastSuccessAt: now, lastError: null, failureCount: 0, ...(page ? { syncCursor: page.cursor } : {}) }).where(eq(s.connections.id, conn.id));
      await tx.insert(s.syncRuns).values({ connectionId: conn.id, trigger, status: "success", stats, startedAt, finishedAt: now });
    });
    await audit({ userId: conn.userId, actor: "system", action: "connection.sync_succeeded", entity: "connection", entityId: conn.id, meta: { trigger, ...stats } });
    if (provider === plaidProvider) await autoIdentifyPlaceholders(conn.userId);
    // Offer credits arrive as card activity: mark the matching offers as used.
    await reconcileOffers(conn.userId).catch((e) => console.error("offer reconcile failed", e));
    return { ok: true, retryable: false, stats };
  } catch (e) {
    const pe = e instanceof ProviderError ? e : new ProviderError("TRANSIENT", "Unexpected error during sync.");
    if (!(e instanceof ProviderError)) console.error("[sync] unexpected error", e);
    const failureCount = conn.failureCount + 1;
    const status = pe.code === "REAUTH_REQUIRED" ? ("reauth_required" as const) : ("error" as const);
    await db.update(s.connections).set({ status, lastSyncAt: new Date(), lastError: pe.message.slice(0, 300), failureCount }).where(eq(s.connections.id, conn.id));
    await db.insert(s.syncRuns).values({ connectionId: conn.id, trigger, status: "failed", stats, error: `${pe.code}: ${pe.message}`.slice(0, 400), startedAt, finishedAt: new Date() });
    await audit({ userId: conn.userId, actor: "system", action: "connection.sync_failed", entity: "connection", entityId: conn.id, meta: { trigger, code: pe.code, failureCount } });
    if (pe.code === "REAUTH_REQUIRED") {
      await notify(conn.userId, { category: "integrations", title: `Reconnect ${conn.institutionName}`, body: `Access to ${conn.institutionName} has expired. Your cards still show the last synced values until you reconnect.`, link: "/connections", dedupeKey: `reauth:${conn.id}:${today()}` });
    } else if (failureCount === 3) {
      await notify(conn.userId, { category: "integrations", title: `${conn.institutionName} is not syncing`, body: `The last 3 sync attempts failed. Balances and transactions for this connection may be out of date.`, link: "/connections", dedupeKey: `syncfail:${conn.id}:${today()}` });
    }
    return { ok: false, retryable: pe.retryable, error: pe.message, stats };
  }
}

export async function syncNow(userId: string, id: string) {
  const conn = await ownedConnection(userId, id);
  if (conn.status === "revoked") throw new UserError("This connection was revoked. Connect again to resume syncing.");
  if (conn.status === "reauth_required") throw new UserError("Reconnect this institution before syncing.");
  return syncConnection(id, "manual");
}

/** Run the provider's consent flow again for an existing connection, keeping its cards and history. */
export async function reconnect(userId: string, id: string) {
  const conn = await ownedConnection(userId, id);
  const provider = providerById(conn.providerId);
  if (!provider || provider.info.status !== "available") throw new UserError("This provider is not available.");
  if (provider === plaidProvider) throw new UserError("Reconnect this bank through Plaid on the Connections page.");
  if (conn.accessTokenEnc) await provider.revoke(decrypt(conn.accessTokenEnc)).catch(() => undefined);
  const { accessToken } = await provider.connect(conn.institutionId, conn.scopes as Scope[]);
  const db = await getDb();
  await db.update(s.connections).set({ accessTokenEnc: encrypt(accessToken), status: "active", revokedAt: null, consentedAt: new Date(), lastError: null, failureCount: 0 }).where(eq(s.connections.id, id));
  await db.update(s.userCards).set({ dataSource: provider.info.kind === "sandbox" ? "sandbox" : "provider" }).where(and(eq(s.userCards.userId, userId), eq(s.userCards.connectionId, id)));
  await audit({ userId, actor: "user", action: "connection.consent_renewed", entity: "connection", entityId: id, meta: { scopes: conn.scopes } });
  return syncConnection(id, "manual");
}

/**
 * Revoke consent: tell the provider, destroy our token, and stop all syncing.
 * Cards stay in the wallet as manual cards; `deleteData` also removes transactions and offers that came from the connection.
 */
export async function revokeConnection(userId: string, id: string, deleteData: boolean) {
  const conn = await ownedConnection(userId, id);
  const provider = providerById(conn.providerId);
  let providerRevoked = false;
  if (conn.accessTokenEnc && provider) {
    try { await provider.revoke(decrypt(conn.accessTokenEnc)); providerRevoked = true; } catch { /* token is destroyed below regardless */ }
  }
  const db = await getDb();
  await db.transaction(async (tx) => {
    const cards = await tx.select({ id: s.userCards.id }).from(s.userCards).where(and(eq(s.userCards.userId, userId), eq(s.userCards.connectionId, id)));
    const ids = cards.map((c) => c.id);
    if (deleteData && ids.length) {
      await tx.delete(s.transactions).where(and(inArray(s.transactions.userCardId, ids), inArray(s.transactions.source, ["sandbox", "provider"])));
      await tx.delete(s.offers).where(and(inArray(s.offers.userCardId, ids), inArray(s.offers.source, ["sandbox", "provider"])));
    }
    if (ids.length) await tx.update(s.userCards).set({ dataSource: "manual" }).where(inArray(s.userCards.id, ids));
    await tx.update(s.connections).set({ status: "revoked", revokedAt: new Date(), accessTokenEnc: null, lastError: null }).where(eq(s.connections.id, id));
  });
  await audit({ userId, actor: "user", action: "connection.consent_revoked", entity: "connection", entityId: id, meta: { providerRevoked, deletedSyncedData: deleteData } });
}

export async function revokeAllConnections(userId: string) {
  const db = await getDb();
  const rows = await db.select({ id: s.connections.id, status: s.connections.status }).from(s.connections).where(eq(s.connections.userId, userId));
  for (const r of rows) if (r.status !== "revoked") await revokeConnection(userId, r.id, true);
}

/** Activate an offer at the provider. Only possible for provider-sourced offers on a connection with the offers_activate scope. */
export async function activateOfferViaProvider(userId: string, offerId: string) {
  const db = await getDb();
  const [row] = await db.select({ offer: s.offers, card: s.userCards }).from(s.offers).innerJoin(s.userCards, eq(s.userCards.id, s.offers.userCardId)).where(and(eq(s.offers.id, offerId), eq(s.offers.userId, userId)));
  if (!row) throw new NotFoundError("Offer");
  if (row.offer.source === "manual" || !row.offer.externalId || !row.card.connectionId) throw new UserError("This offer was entered manually. Activate it with your card issuer, then mark it activated here.");
  const conn = await ownedConnection(userId, row.card.connectionId);
  const provider = providerById(conn.providerId);
  if (conn.status !== "active" || !conn.accessTokenEnc) throw new UserError("The connection for this card is not active. Reconnect it first.");
  if (!conn.scopes.includes("offers_activate") || !provider?.activateOffer) throw new UserError("You have not granted permission to activate offers on this connection.");
  try {
    await provider.activateOffer(decrypt(conn.accessTokenEnc), row.offer.externalId);
  } catch (e) {
    await audit({ userId, actor: "user", action: "offer.provider_activation_failed", entity: "offer", entityId: offerId, meta: { providerId: conn.providerId } });
    throw new UserError(e instanceof ProviderError ? `Could not activate: ${e.message}` : "Could not activate the offer. Try again later.");
  }
  await db.update(s.offers).set({ status: "activated" }).where(eq(s.offers.id, offerId));
  await audit({ userId, actor: "user", action: "offer.activated_via_provider", entity: "offer", entityId: offerId, meta: { providerId: conn.providerId, simulated: provider.info.kind === "sandbox" } });
}

export async function recentSyncRuns(userId: string, limit = 20) {
  const db = await getDb();
  return db.select({ run: s.syncRuns, institutionName: s.connections.institutionName }).from(s.syncRuns).innerJoin(s.connections, eq(s.connections.id, s.syncRuns.connectionId))
    .where(eq(s.connections.userId, userId)).orderBy(desc(s.syncRuns.startedAt)).limit(limit);
}
