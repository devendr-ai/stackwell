import "server-only";
import { and, asc, desc, eq, inArray, lt, lte, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";

const s = schema;
export type JobRow = typeof s.jobs.$inferSelect;
export type JobHandler = (payload: Record<string, unknown>, job: JobRow) => Promise<Record<string, unknown> | void>;

const LOCK_TIMEOUT_MS = 10 * 60_000;
/** 30s, 1m, 2m, 4m … capped at 1h. */
export const backoffMs = (attempt: number) => Math.min(3600_000, 30_000 * 2 ** Math.max(0, attempt - 1));

/**
 * Enqueue a job. The idempotency key is unique, so scheduling the same unit of work twice
 * (two tickers, a retry of the scheduler, a double click) results in exactly one job.
 */
export async function enqueue(type: string, payload: Record<string, unknown>, opts: { key: string; runAt?: Date; maxAttempts?: number }): Promise<boolean> {
  const db = await getDb();
  const res = await db.insert(s.jobs).values({ type, payload, idempotencyKey: opts.key, runAt: opts.runAt ?? new Date(), maxAttempts: opts.maxAttempts ?? 5 }).onConflictDoNothing({ target: s.jobs.idempotencyKey }).returning({ id: s.jobs.id });
  return res.length > 0;
}

/**
 * Run due jobs. Each job is claimed with a conditional UPDATE, so concurrent workers never run the same job.
 * A job left "running" past the lock timeout (crashed worker) becomes claimable again.
 */
export async function runDueJobs(handlers: Record<string, JobHandler>, limit = 20, now = new Date()) {
  const db = await getDb();
  const stale = new Date(now.getTime() - LOCK_TIMEOUT_MS);
  const due = await db.select({ id: s.jobs.id }).from(s.jobs)
    .where(or(and(eq(s.jobs.status, "queued"), lte(s.jobs.runAt, now)), and(eq(s.jobs.status, "running"), lt(s.jobs.lockedAt, stale))))
    .orderBy(asc(s.jobs.runAt)).limit(limit);
  const summary = { claimed: 0, succeeded: 0, retried: 0, dead: 0 };
  for (const { id } of due) {
    const [job] = await db.update(s.jobs).set({ status: "running", lockedAt: now, attempts: sql`${s.jobs.attempts} + 1` })
      .where(and(eq(s.jobs.id, id), or(and(eq(s.jobs.status, "queued"), lte(s.jobs.runAt, now)), and(eq(s.jobs.status, "running"), lt(s.jobs.lockedAt, stale))))).returning();
    if (!job) continue; // another worker claimed it
    summary.claimed++;
    try {
      const handler = handlers[job.type];
      if (!handler) throw new Error(`No handler registered for job type "${job.type}"`);
      const result = (await handler(job.payload, job)) ?? {};
      await db.update(s.jobs).set({ status: "succeeded", finishedAt: new Date(), lockedAt: null, lastError: null, result }).where(eq(s.jobs.id, job.id));
      summary.succeeded++;
    } catch (e) {
      const message = (e as Error).message?.slice(0, 500) ?? "Unknown error";
      const exhausted = job.attempts >= job.maxAttempts || e instanceof PermanentJobError;
      await db.update(s.jobs).set(exhausted
        ? { status: "dead", finishedAt: new Date(), lockedAt: null, lastError: message }
        : { status: "queued", lockedAt: null, lastError: message, runAt: new Date(Date.now() + backoffMs(job.attempts)) }).where(eq(s.jobs.id, job.id));
      if (exhausted) { summary.dead++; console.error(`[jobs] ${job.type} ${job.id} dead after ${job.attempts} attempts: ${message}`); } else summary.retried++;
    }
  }
  return summary;
}

/** Throw from a handler to fail a job without retrying (the work can never succeed as-is). */
export class PermanentJobError extends Error {}

export async function recentJobs(limit = 60) {
  const db = await getDb();
  return db.select().from(s.jobs).orderBy(desc(s.jobs.createdAt)).limit(limit);
}

export async function jobCounts() {
  const db = await getDb();
  const rows = await db.select({ status: s.jobs.status, n: sql<number>`count(*)::int` }).from(s.jobs).groupBy(s.jobs.status);
  return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Partial<Record<JobRow["status"], number>>;
}

export async function retryDeadJob(id: string) {
  const db = await getDb();
  await db.update(s.jobs).set({ status: "queued", attempts: 0, runAt: new Date(), lastError: null, finishedAt: null }).where(and(eq(s.jobs.id, id), eq(s.jobs.status, "dead")));
}

export async function pruneJobs(olderThan: Date) {
  const db = await getDb();
  const res = await db.delete(s.jobs).where(and(inArray(s.jobs.status, ["succeeded", "dead"]), lt(s.jobs.createdAt, olderThan))).returning({ id: s.jobs.id });
  return res.length;
}
