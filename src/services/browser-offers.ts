import "server-only";
import { and, desc, eq, inArray, isNotNull, lt, ne } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { today } from "@/domain/dates";
import { containsCardNumber } from "@/domain/guards";
import { findMerchant } from "@/domain/merchants";
import { cleanMerchant, ISSUERS, issuerIdOf, parseOfferText, type IssuerId } from "@/domain/offer-text";
import { audit } from "@/lib/audit";
import { randomToken, sha256 } from "@/lib/crypto";
import { UserError } from "@/lib/errors";
import { getWallet } from "./wallet";

/* ------------------------------- tokens ------------------------------- */

const MAX_TOKENS = 5;

/** Creates an extension token. The plain token is returned once and only its hash is stored. */
export async function createExtensionToken(userId: string, label: string): Promise<string> {
  const db = await getDb();
  const existing = await db.select({ h: s.extensionTokens.tokenHash }).from(s.extensionTokens).where(eq(s.extensionTokens.userId, userId));
  if (existing.length >= MAX_TOKENS) throw new UserError(`You can have up to ${MAX_TOKENS} extension tokens. Revoke one first.`);
  const token = `swx_${randomToken(24)}`;
  await db.insert(s.extensionTokens).values({ tokenHash: sha256(token), userId, label: label.trim().slice(0, 40) || "Browser extension" });
  await audit({ userId, actor: "user", action: "extension_token.created" });
  return token;
}

export async function listExtensionTokens(userId: string) {
  const db = await getDb();
  return db.select({ id: s.extensionTokens.tokenHash, label: s.extensionTokens.label, kind: s.extensionTokens.kind, lastUsedAt: s.extensionTokens.lastUsedAt, createdAt: s.extensionTokens.createdAt })
    .from(s.extensionTokens).where(eq(s.extensionTokens.userId, userId)).orderBy(desc(s.extensionTokens.createdAt));
}

export async function revokeExtensionToken(userId: string, tokenHash: string) {
  const db = await getDb();
  await db.delete(s.extensionTokens).where(and(eq(s.extensionTokens.userId, userId), eq(s.extensionTokens.tokenHash, tokenHash)));
  await audit({ userId, actor: "user", action: "extension_token.revoked" });
}

/** Resolves a bearer token to its user, recording when it was last used. */
export async function userForExtensionToken(token: string | null | undefined): Promise<string | null> {
  // Extension tokens (swx_) and iPhone-app tokens (swm_) can both send offers.
  if (!token || !(token.startsWith("swx_") || token.startsWith("swm_")) || token.length > 120) return null;
  const db = await getDb();
  const [row] = await db.update(s.extensionTokens).set({ lastUsedAt: new Date() }).where(eq(s.extensionTokens.tokenHash, sha256(token))).returning({ userId: s.extensionTokens.userId });
  return row?.userId ?? null;
}

/* -------------------------------- sync -------------------------------- */

export interface SyncTile { merchant: string; text: string; added: boolean; externalId?: string | null }
export interface SyncPayload { issuer: string; last4?: string | null; userCardId?: string | null; tiles: SyncTile[] }
export interface CardChoice { id: string; name: string; last4: string | null }

export class NeedsCardChoice extends Error {
  constructor(public candidates: CardChoice[]) { super("Pick which card these offers belong to."); }
}

const MAX_TILES = 400;
/** Offers not seen on the issuer's page for this long, and never added, are removed (they were withdrawn or expired). */
const STALE_DAYS = 21;

function validate(p: SyncPayload): { issuer: IssuerId; tiles: SyncTile[] } {
  if (!p || typeof p !== "object") throw new UserError("Invalid request.");
  if (!(p.issuer in ISSUERS)) throw new UserError("This issuer is not supported yet.");
  if (!Array.isArray(p.tiles)) throw new UserError("No offers in request.");
  if (p.tiles.length > MAX_TILES) throw new UserError(`Too many offers in one request (max ${MAX_TILES}).`);
  if (p.last4 != null && !/^\d{4}$/.test(String(p.last4))) throw new UserError("Card ending must be 4 digits.");
  const tiles = p.tiles.filter((t) => t && typeof t.merchant === "string" && typeof t.text === "string")
    .map((t) => ({ merchant: t.merchant.slice(0, 120), text: t.text.slice(0, 600), added: t.added === true, externalId: typeof t.externalId === "string" ? t.externalId.slice(0, 120) : null }))
    // never keep anything that looks like a full card number
    .filter((t) => !containsCardNumber(t.merchant) && !containsCardNumber(t.text));
  return { issuer: p.issuer as IssuerId, tiles };
}

export async function syncBrowserOffers(userId: string, payload: SyncPayload, on = today()) {
  const { issuer, tiles } = validate(payload);
  const wallet = (await getWallet(userId)).filter((w) => w.uc.isActive && issuerIdOf(w.card.issuerName) === issuer);
  if (!wallet.length) throw new UserError(`No active ${ISSUERS[issuer].name} card in your Stackwell wallet. Add it first.`);
  const choice = (w: (typeof wallet)[number]): CardChoice => ({ id: w.uc.id, name: w.displayName, last4: w.uc.last4 });

  const card = (payload.userCardId && wallet.find((w) => w.uc.id === payload.userCardId))
    || (payload.last4 && wallet.find((w) => w.uc.last4 === payload.last4))
    || (wallet.length === 1 ? wallet[0] : null);
  if (!card) throw new NeedsCardChoice(wallet.map(choice));

  const db = await getDb();
  const now = new Date();
  const existing = await db.select().from(s.offers).where(and(eq(s.offers.userCardId, card.uc.id), eq(s.offers.source, "browser")));
  const byExt = new Map(existing.map((o) => [o.externalId, o]));
  let added = 0, updated = 0, skipped = 0;
  const seen = new Set<string>();

  for (const t of tiles) {
    const parsed = parseOfferText(`${t.text}`, on);
    const merchant = cleanMerchant(t.merchant);
    if (!parsed || !merchant) { skipped++; continue; }
    const externalId = t.externalId ? `id:${t.externalId}` : `h:${sha256(`${merchant.toLowerCase()}|${parsed.rewardKind}|${parsed.rewardValue}|${parsed.minSpendCents ?? ""}`).slice(0, 24)}`;
    if (seen.has(externalId)) continue;
    seen.add(externalId);
    const fields = {
      merchant, merchantId: findMerchant(merchant)?.id ?? null, rewardKind: parsed.rewardKind, rewardValue: parsed.rewardValue,
      maxRewardCents: parsed.maxRewardCents, minSpendCents: parsed.minSpendCents, expiresOn: parsed.expiresOn, terms: t.text.replace(/\s+/g, " ").slice(0, 400), lastSeenAt: now,
    };
    const prev = byExt.get(externalId);
    if (prev) {
      // The bank's page is the truth for added / not added; a purchase the user marked as used stays used.
      const status = prev.status === "used" ? "used" : t.added ? "activated" : "available";
      await db.update(s.offers).set({ ...fields, expiresOn: fields.expiresOn ?? prev.expiresOn, status, ...(status === "activated" && !prev.activatedAt ? { activatedAt: now } : {}) }).where(eq(s.offers.id, prev.id));
      updated++;
    } else {
      await db.insert(s.offers).values({ userId, userCardId: card.uc.id, source: "browser", externalId, status: t.added ? "activated" : "available", activatedAt: t.added ? now : null, ...fields });
      added++;
    }
  }

  const cutoff = new Date(now.getTime() - STALE_DAYS * 86400000);
  const removed = await db.delete(s.offers).where(and(eq(s.offers.userCardId, card.uc.id), eq(s.offers.source, "browser"), eq(s.offers.status, "available"), isNotNull(s.offers.lastSeenAt), lt(s.offers.lastSeenAt, cutoff))).returning({ id: s.offers.id });
  await db.update(s.userCards).set({ offersSyncedAt: now }).where(eq(s.userCards.id, card.uc.id));
  await audit({ userId, actor: "user", action: "offers.browser_sync", entity: "user_card", entityId: card.uc.id, meta: { issuer, added, updated, skipped, removed: removed.length } });
  return { card: choice(card), added, updated, skipped, removed: removed.length, total: seen.size };
}

/** Per supported-issuer card: when its offers were last synced and how many are on file. */
/** A card's offers count as stale (and earn a weekly reminder) after this many days without a sync. */
export const REFRESH_DAYS = 7;

export async function offerSyncStatus(userId: string, now = new Date()) {
  const db = await getDb();
  const wallet = (await getWallet(userId)).filter((w) => w.uc.isActive && issuerIdOf(w.card.issuerName));
  const ids = wallet.map((w) => w.uc.id);
  const rows = ids.length ? await db.select({ cardId: s.offers.userCardId, status: s.offers.status }).from(s.offers).where(and(inArray(s.offers.userCardId, ids), eq(s.offers.source, "browser"), ne(s.offers.status, "used"))) : [];
  const tokens = await listExtensionTokens(userId);
  return {
    connected: tokens.some((t) => t.lastUsedAt),
    hasToken: tokens.length > 0,
    cards: wallet.map((w) => {
      const mine = rows.filter((r) => r.cardId === w.uc.id);
      const issuer = issuerIdOf(w.card.issuerName)!;
      return { id: w.uc.id, name: w.displayName, last4: w.uc.last4, issuer, issuerName: ISSUERS[issuer].name, offersUrl: ISSUERS[issuer].offersUrl, syncedAt: w.uc.offersSyncedAt, stale: !w.uc.offersSyncedAt || now.getTime() - w.uc.offersSyncedAt.getTime() > REFRESH_DAYS * 86400000, count: mine.length, notAdded: mine.filter((r) => r.status === "available").length };
    }),
  };
}
