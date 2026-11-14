import "server-only";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { loadCards } from "@/catalog/service";
import { addDays, today } from "@/domain/dates";
import { audit } from "@/lib/audit";
import { decrypt, encrypt } from "@/lib/crypto";
import { NotFoundError, UserError } from "@/lib/errors";
import { notify } from "@/notifications/service";
import { plaidProvider } from "./plaid";
import { sandboxProvider } from "./sandbox";
import { ProviderError, type FinancialDataProvider, type Scope } from "./types";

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

  // Account discovery: create wallet cards for accounts we can match to the catalog.
  const accounts = await provider.discoverAccounts(accessToken);
  const known = new Set((await loadCards(accounts.map((a) => a.suggestedCatalogId).filter((x): x is string => !!x))).map((c) => c.id));
  let created = 0;
  for (const a of accounts) {
    if (!a.suggestedCatalogId || !known.has(a.suggestedCatalogId)) continue;
    await db.insert(s.userCards).values({ userId, catalogCardId: a.suggestedCatalogId, nickname: `${a.name} (${institutionName})`, last4: a.mask && /^\d{4}$/.test(a.mask) ? a.mask : null, dataSource: provider.info.kind === "sandbox" ? "sandbox" : "provider", connectionId: conn.id, externalAccountId: a.externalId });
    created++;
  }
  await audit({ userId, actor: "system", action: "connection.accounts_discovered", entity: "connection", entityId: conn.id, meta: { found: accounts.length, added: created } });
  const first = await syncConnection(conn.id, "connect");
  return { connectionId: conn.id, accountsAdded: created, firstSync: first };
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
    const txns = has("transactions") ? await provider.fetchTransactions(token, since) : [];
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
      await tx.update(s.connections).set({ status: "active", lastSyncAt: now, lastSuccessAt: now, lastError: null, failureCount: 0 }).where(eq(s.connections.id, conn.id));
      await tx.insert(s.syncRuns).values({ connectionId: conn.id, trigger, status: "success", stats, startedAt, finishedAt: now });
    });
    await audit({ userId: conn.userId, actor: "system", action: "connection.sync_succeeded", entity: "connection", entityId: conn.id, meta: { trigger, ...stats } });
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
