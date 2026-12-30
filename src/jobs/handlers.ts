import "server-only";
import { refreshRotating } from "@/services/rotating";
import { eq, inArray, lt } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { syncConnection } from "@/integrations/service";
import { deliverEmail, scanReminders } from "@/notifications/service";
import { enqueue, PermanentJobError, pruneJobs, runDueJobs, type JobHandler } from "./queue";

const s = schema;

export const handlers: Record<string, JobHandler> = {
  /** Scheduled sync for one connection. Retryable provider errors re-queue with backoff; others stop until the user acts. */
  "connection.sync": async (payload) => {
    const out = await syncConnection(String(payload.connectionId), "scheduled");
    if (out.ok) return out.stats;
    if (out.retryable) throw new Error(out.error ?? "Sync failed");
    throw new PermanentJobError(out.error ?? "Sync cannot proceed without user action");
  },
  /** Deadline scan for one user: offers, benefits, bonuses, payments. */
  "reminders.scan": async (payload) => {
    const userId = String(payload.userId);
    const created = await scanReminders(userId);
    // Email is a separate job so a mail outage never blocks or rolls back reminder creation.
    if (created > 0) await enqueue("email.deliver", { userId }, { key: `email:${userId}:${new Date().toISOString().slice(0, 13)}` });
    return { created };
  },
  "email.deliver": async (payload) => ({ ...(await deliverEmail(String(payload.userId))) }),
  "rotating.refresh": async () => ({ ...(await refreshRotating()) }),
  "maintenance.cleanup": async () => {
    const db = await getDb();
    const sessions = await db.delete(s.sessions).where(lt(s.sessions.expiresAt, new Date())).returning({ t: s.sessions.tokenHash });
    const jobsPruned = await pruneJobs(new Date(Date.now() - 14 * 86400_000));
    await db.delete(s.rateLimits).where(lt(s.rateLimits.windowStart, new Date(Date.now() - 86400_000)));
    return { expiredSessions: sessions.length, jobsPruned };
  },
};

const bucket = (now: Date, hours: number) => Math.floor(now.getTime() / (hours * 3600_000));

/** Enqueue recurring work. Keys are time-bucketed, so calling this as often as you like schedules each unit once per bucket. */
export async function scheduleRecurring(now = new Date()) {
  const db = await getDb();
  let scheduled = 0;
  const conns = await db.select({ id: s.connections.id }).from(s.connections).where(inArray(s.connections.status, ["active", "error"]));
  for (const c of conns) if (await enqueue("connection.sync", { connectionId: c.id }, { key: `sync:${c.id}:${bucket(now, 6)}`, maxAttempts: 4 })) scheduled++;
  const users = await db.select({ id: s.users.id }).from(s.users);
  for (const u of users) {
    if (await enqueue("reminders.scan", { userId: u.id }, { key: `reminders:${u.id}:${bucket(now, 6)}` })) scheduled++;
    if (await enqueue("email.deliver", { userId: u.id }, { key: `email-sweep:${u.id}:${bucket(now, 1)}` })) scheduled++;
  }
  if (await enqueue("maintenance.cleanup", {}, { key: `cleanup:${bucket(now, 24)}` })) scheduled++;
  if (await enqueue("rotating.refresh", {}, { key: `rotating:${bucket(now, 24)}`, maxAttempts: 3 })) scheduled++;
  return scheduled;
}

/** One scheduler pass: schedule recurring work, then run whatever is due. */
export async function tick(now = new Date()) {
  const scheduled = await scheduleRecurring(now);
  const ran = await runDueJobs(handlers, 25, now);
  return { scheduled, ...ran };
}

const lazy = globalThis as unknown as { __stackwellLastLazyTick?: number };
const LAZY_TICK_MS = 10 * 60_000;

/**
 * Serverless fallback: run a scheduler pass at most every 10 minutes per instance, triggered by normal traffic.
 * Safe to overlap with cron or other instances because scheduling and job claiming are idempotent.
 */
export async function lazyTick() {
  const now = Date.now();
  if (lazy.__stackwellLastLazyTick && now - lazy.__stackwellLastLazyTick < LAZY_TICK_MS) return;
  lazy.__stackwellLastLazyTick = now;
  try { await tick(); } catch (e) { console.error("[jobs] lazy tick failed", e); }
}

/** Run a reminder scan for one user right away (used after sign-in so the inbox is never empty by accident). */
export async function scanNow(userId: string) {
  const [u] = await (await getDb()).select({ id: s.users.id }).from(s.users).where(eq(s.users.id, userId));
  if (u) await scanReminders(userId);
}
