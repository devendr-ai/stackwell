import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { quarterOf, today } from "@/domain/dates";
import { parseDiscoverFeed, type Calendar } from "@/domain/rotating";
import seed from "@/catalog/data/rotating.json";

const DISCOVER_FEED = "https://card.discover.com/cardissuer/public/rewards/offer/v1/offer-categories";
type Seed = { cards: Record<string, { issuer: string; activateUrl: string; quarters: Calendar }> };
const SEED = seed as unknown as Seed;

export const rotatingCardIds = () => Object.keys(SEED.cards);
export const activateUrlFor = (catalogCardId: string | null | undefined) => (catalogCardId ? SEED.cards[catalogCardId]?.activateUrl ?? null : null);

/** catalog card id -> quarter -> categories. Refreshed rows override the seed file. */
export async function rotatingCalendars(): Promise<Record<string, Calendar>> {
  const out: Record<string, Calendar> = {};
  for (const [id, c] of Object.entries(SEED.cards)) out[id] = { ...c.quarters };
  const db = await getDb();
  for (const r of await db.select().from(s.rotatingQuarters)) {
    out[r.catalogCardId] = { ...(out[r.catalogCardId] ?? {}), [r.quarter]: { title: r.title, categories: r.categories, merchants: r.merchants, exclusions: r.exclusions, activateFrom: r.activateFrom, source: r.source } };
  }
  return out;
}

/** Pulls Discover's public calendar and stores any quarter it can map. Quarters with unknown words are skipped, not guessed. */
export async function refreshRotating(): Promise<{ stored: number; skipped: string[] }> {
  const res = await fetch(DISCOVER_FEED, { headers: { Accept: "application/json", "User-Agent": "Stackwell/1.0" }, signal: AbortSignal.timeout(15000), cache: "no-store" });
  if (!res.ok) throw new Error(`Discover feed returned ${res.status}`);
  const { calendar, unmapped } = parseDiscoverFeed(await res.json(), DISCOVER_FEED);
  const db = await getDb();
  let stored = 0;
  const skipped: string[] = [];
  for (const [quarter, e] of Object.entries(calendar)) {
    if (!e.categories.length && !e.merchants.length) { skipped.push(`${quarter}: ${e.title}`); continue; }
    if (unmapped.length && e.title && unmapped.some((u) => e.title.includes(u))) { skipped.push(`${quarter}: ${e.title} (unknown: ${unmapped.join(", ")})`); continue; }
    await db.insert(s.rotatingQuarters).values({ catalogCardId: "discover-it-cash-back", quarter, title: e.title, categories: e.categories, merchants: e.merchants, exclusions: e.exclusions, activateFrom: e.activateFrom, source: e.source })
      .onConflictDoUpdate({ target: [s.rotatingQuarters.catalogCardId, s.rotatingQuarters.quarter], set: { title: e.title, categories: e.categories, merchants: e.merchants, exclusions: e.exclusions, activateFrom: e.activateFrom, source: e.source, fetchedAt: sql`now()` } });
    stored++;
  }
  return { stored, skipped };
}

export async function lastRefresh(): Promise<Date | null> {
  const db = await getDb();
  const [r] = await db.select({ at: sql<Date>`max(${s.rotatingQuarters.fetchedAt})` }).from(s.rotatingQuarters).where(eq(s.rotatingQuarters.catalogCardId, "discover-it-cash-back"));
  return r?.at ? new Date(r.at) : null;
}

export const currentQuarter = (on = today()) => quarterOf(on);
