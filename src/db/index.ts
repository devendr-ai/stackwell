import "server-only";
import path from "node:path";
import fs from "node:fs";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./schema";

/**
 * One Postgres dialect everywhere.
 * - DATABASE_URL set  -> node-postgres pool (production / shared environments).
 * - DATABASE_URL unset -> embedded Postgres (PGlite) persisted at .data/pglite (development),
 *   or in memory when STACKWELL_DB=memory (tests).
 * Both drivers expose the same Drizzle query API, so application code sees a single type.
 */
export type DB = PgliteDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export { schema };

const MIGRATIONS = path.join(process.cwd(), "drizzle");
const g = globalThis as unknown as { __stackwellDb?: Promise<DB> };

async function create(): Promise<DB> {
  // Tests always use the in-memory database, even if a DATABASE_URL leaks in from the environment.
  const url = process.env.STACKWELL_DB === "memory" ? undefined : process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    // Serverless instances each hold their own pool, so keep it small there and use the provider's pooled connection string.
    const serverless = !!process.env.VERCEL;
    const db = drizzle(new Pool({ connectionString: url, max: serverless ? 3 : 10, idleTimeoutMillis: serverless ? 10_000 : 30_000 }), { schema });
    // On Vercel, migrations run once in the build step (`npm run vercel-build`), not on every cold start.
    const auto = process.env.STACKWELL_MIGRATE === "1" || (process.env.DB_AUTO_MIGRATE ?? (process.env.VERCEL ? "false" : "true")) !== "false";
    if (auto) await migrate(db, { migrationsFolder: MIGRATIONS });
    return db as unknown as DB;
  }
  if (process.env.NODE_ENV === "production" && process.env.STACKWELL_ALLOW_EMBEDDED_DB !== "true") {
    throw new Error("DATABASE_URL is required in production. Embedded PGlite is for development and tests only.");
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  let client;
  if (process.env.STACKWELL_DB === "memory") client = new PGlite();
  else {
    const dir = path.join(process.cwd(), ".data", "pglite");
    fs.mkdirSync(dir, { recursive: true });
    client = new PGlite(dir);
  }
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db;
}

export function getDb(): Promise<DB> {
  if (!g.__stackwellDb) {
    g.__stackwellDb = create().catch((e) => { g.__stackwellDb = undefined; throw e; });
  }
  return g.__stackwellDb;
}

/** Tests only: drop the cached instance so the next getDb() builds a fresh in-memory database. */
export function resetDbForTests() {
  g.__stackwellDb = undefined;
}

export const isEmbeddedDb = () => !process.env.DATABASE_URL;
