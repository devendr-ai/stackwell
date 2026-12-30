import "server-only";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { NotificationPrefs } from "@/db/schema";
import { daysBetween, today } from "@/domain/dates";
import { getSettings } from "@/services/accounts";
import { benefitsOverview, listTrackers, renewals } from "@/services/benefits";
import { offerSyncStatus, REFRESH_DAYS } from "@/services/browser-offers";
import { rotatingStatus } from "@/services/rotating-status";
import { cardValues } from "@/services/card-value";
import { getWallet } from "@/services/wallet";
import { emailTransport } from "./email";

const s = schema;
/** Monday of the ISO week containing `on`, used to send weekly reminders at most once a week. */
const weekOf = (on: string) => { const d = new Date(`${on}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
type Category = keyof NotificationPrefs["categories"];
export interface NewNotification { category: Category; title: string; body: string; link?: string; dedupeKey: string }

/**
 * Create an in-app notification, once per dedupe key. Respects the user's category preferences.
 * Email is only *requested* here (email_state = pending); sending happens in a separate job so a mail
 * failure can never affect the notification itself or any financial data.
 */
export async function notify(userId: string, n: NewNotification): Promise<boolean> {
  const settings = await getSettings(userId);
  const prefs = settings.notifications;
  if (!prefs.categories[n.category]) return false;
  if (!prefs.inApp && !prefs.email) return false;
  const db = await getDb();
  const res = await db.insert(s.notifications).values({ userId, category: n.category, title: n.title.slice(0, 140), body: n.body.slice(0, 600), link: n.link ?? null, dedupeKey: n.dedupeKey, emailState: prefs.email ? "pending" : "not_requested" })
    .onConflictDoNothing({ target: [s.notifications.userId, s.notifications.dedupeKey] }).returning({ id: s.notifications.id });
  return res.length > 0;
}

const $ = (cents: number) => `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
const inDays = (n: number) => (n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);

/**
 * Scan one user's wallet for upcoming deadlines and create reminders. Idempotent: every reminder has a
 * dedupe key tied to the specific deadline, so running this any number of times produces each reminder once.
 */
export async function scanReminders(userId: string, on = today()): Promise<number> {
  const prefs = (await getSettings(userId)).notifications;
  let created = 0;
  const add = async (n: NewNotification) => { if (await notify(userId, n)) created++; };

  // Shopping offers (card-linked merchant deals) do not send alerts: there are too many and most are at stores
  // people never visit. They stay on the Offers page, ranked by relevance. Clear any old unread ones.
  const db = await getDb();
  await db.delete(s.notifications).where(and(eq(s.notifications.userId, userId), isNull(s.notifications.readAt), sql`${s.notifications.dedupeKey} like 'offer-exp:%'`));
  if (prefs.categories.offers) {
    // Weekly nudge to refresh offers from the banks, only for people who set up the browser extension.
    const sync = await offerSyncStatus(userId, new Date(`${on}T12:00:00Z`));
    const stale = sync.hasToken ? sync.cards.filter((c) => c.stale) : [];
    if (stale.length) {
      const names = stale.map((c) => `${c.name}${c.last4 ? ` ••${c.last4}` : ""}`);
      await add({
        category: "offers", title: `Refresh your card offers (${stale.length} card${stale.length === 1 ? "" : "s"})`,
        body: `${names.slice(0, 4).join(", ")}${names.length > 4 ? ` and ${names.length - 4} more` : ""} not synced in over ${REFRESH_DAYS} days. Open each card's offers page at your bank while signed in; the Stackwell extension updates your list.`,
        link: "/offers", dedupeKey: `offer-refresh:${weekOf(on)}`,
      });
    }
  }
  if (prefs.categories.benefits) {
    for (const b of await benefitsOverview(userId, on)) {
      if (b.hidden) continue;
      const amount = b.status.amountCents ?? b.benefit.amountCents ?? 0;
      // A credit that needs enrollment before it can be used: once a year until marked enrolled.
      if (b.status.blocker?.startsWith("Enrollment required")) {
        await add({ category: "benefits", title: `Enroll to use ${amount ? `your ${$(amount)} ` : ""}${b.benefit.name}`, body: `${b.item.displayName}: this benefit needs enrollment with the issuer before it pays out.${b.benefit.terms ? ` ${b.benefit.terms}` : ""} Mark it enrolled in Stackwell once done.`, link: "/benefits", dedupeKey: `enroll:${b.item.uc.id}:${b.benefit.key}:${on.slice(0, 4)}` });
        continue;
      }
      // A fresh period of a monthly / quarterly / half-year credit just started.
      if (b.status.available && b.status.trackable && b.status.period && b.status.remainingCents && b.status.remainingCents === amount && b.benefit.periodUnit !== "year") {
        const since = daysBetween(b.status.period.start, on);
        if (since >= 0 && since <= 3) await add({ category: "benefits", title: `New ${$(amount)} ${b.benefit.name} for ${b.status.period.label}`, body: `${b.item.displayName}: available until ${b.status.period.end}.${b.benefit.terms ? ` ${b.benefit.terms}` : ""}`, link: "/benefits", dedupeKey: `benefit-new:${b.item.uc.id}:${b.benefit.key}:${b.status.period.start}` });
      }
      if (b.hidden || !b.status.available || !b.status.trackable || !b.status.period || b.status.daysLeft == null || !b.status.remainingCents) continue;
      if (b.status.daysLeft > (b.reminderDays ?? prefs.benefitLeadDays)) continue;
      await add({ category: "benefits", title: `${$(b.status.remainingCents)} of ${b.benefit.name} resets ${inDays(b.status.daysLeft)}`, body: `${b.item.displayName}: ${$(b.status.remainingCents)} unused for ${b.status.period.label}.`, link: "/benefits", dedupeKey: `benefit:${b.item.uc.id}:${b.benefit.key}:${b.status.period.end}` });
    }
    // Quarterly rotating 5%: remind to activate this quarter (at the start and again mid-quarter), and next quarter once activation opens.
    for (const r of await rotatingStatus(userId, on)) {
      const card = `${r.name}${r.last4 ? ` ••${r.last4}` : ""}`;
      if (r.current.entry && !r.current.activated) {
        const late = daysBetween(on, r.current.endsOn) <= 45;
        await add({ category: "benefits", title: `Activate ${r.multiplier}% on ${card} for ${r.current.label}`, body: `${r.current.entry.title}. Not activated yet, so these purchases earn the base rate. Activate with ${r.issuerName}, then tap “I've activated” in Stackwell.`, link: "/benefits", dedupeKey: `rot${late ? "-late" : ""}:${r.cardId}:${r.current.quarter}` });
      }
      if (r.next.entry && !r.next.activated && r.next.canActivate) {
        await add({ category: "benefits", title: `${r.next.label} ${r.multiplier}% categories are out for ${card}`, body: `${r.next.entry.title}. Activation is open now with ${r.issuerName}.`, link: "/benefits", dedupeKey: `rot-next:${r.cardId}:${r.next.quarter}` });
      }
    }
    const due = (await renewals(userId, on)).filter((r) => r.date && r.daysLeft != null && r.daysLeft <= 30 && r.item.card.annualFeeCents);
    const values = due.length ? new Map((await cardValues(userId, on)).map((v) => [v.cardId, v])) : new Map();
    for (const r of due) {
      const v = values.get(r.item.uc.id);
      const verdict = !v || v.verdict === "too_early" ? "" : v.verdict === "keep" ? ` Over the last 12 months it gave back ${$(v.gotBackCents)}, more than the fee.` : ` Over the last 12 months it gave back ${$(v.gotBackCents)}, ${$(v.gapCents)} short of the fee: worth asking for a retention offer or a switch.`;
      await add({ category: "benefits", title: `${r.item.displayName} annual fee ${inDays(r.daysLeft!)}`, body: `${$(r.item.card.annualFeeCents!)} annual fee is expected around ${r.date}, based on ${r.source === "bank" ? "last year's annual fee charge" : r.source === "manual" ? "the renewal date you entered" : "the open date you entered"}.${verdict}`, link: "/card-value", dedupeKey: `renewal:${r.item.uc.id}:${r.date}` });
    }
  }
  if (prefs.categories.bonuses) {
    for (const t of await listTrackers(userId, on)) {
      if (t.state !== "in_progress" && t.state !== "at_risk") continue;
      if (t.daysLeft > prefs.bonusLeadDays || t.remainingCents === 0) continue;
      await add({ category: "bonuses", title: `${$(t.remainingCents)} left to spend ${inDays(t.daysLeft)}: ${t.tracker.title}`, body: `${t.cardName}: ${$(t.spentCents)} of ${$(t.tracker.spendRequiredCents)} so far. Deadline ${t.tracker.deadline}.`, link: "/benefits#trackers", dedupeKey: `tracker:${t.tracker.id}:${t.tracker.deadline}` });
    }
  }
  if (prefs.categories.payments) {
    for (const w of await getWallet(userId)) {
      const { uc } = w;
      if (!uc.isActive || !uc.dueDate || !uc.statementBalanceCents || uc.autopay === "statement" || uc.autopay === "full") continue;
      const left = daysBetween(on, uc.dueDate);
      if (left < 0 || left > prefs.paymentLeadDays) continue;
      const asOf = uc.snapshotUpdatedAt ? ` Balance as of ${uc.snapshotUpdatedAt.toISOString().slice(0, 10)} (${uc.dataSource === "manual" ? "entered manually" : "last sync"}).` : "";
      await add({ category: "payments", title: `${w.displayName} payment due ${inDays(left)}`, body: `Statement balance ${$(uc.statementBalanceCents)} due ${uc.dueDate}.${asOf} Autopay is ${uc.autopay === "unknown" ? "not confirmed" : uc.autopay}.`, link: `/wallet/${uc.id}`, dedupeKey: `due:${uc.id}:${uc.dueDate}` });
    }
  }
  return created;
}

export async function listNotifications(userId: string, limit = 60) {
  const db = await getDb();
  return db.select().from(s.notifications).where(eq(s.notifications.userId, userId)).orderBy(desc(s.notifications.createdAt)).limit(limit);
}

export async function unreadCount(userId: string): Promise<number> {
  const db = await getDb();
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(s.notifications).where(and(eq(s.notifications.userId, userId), isNull(s.notifications.readAt)));
  return r?.n ?? 0;
}

export async function markRead(userId: string, id: string | "all") {
  const db = await getDb();
  await db.update(s.notifications).set({ readAt: new Date() }).where(and(eq(s.notifications.userId, userId), isNull(s.notifications.readAt), id === "all" ? undefined : eq(s.notifications.id, id)));
}

const FREQ_HOURS = { instant: 0, daily: 22, weekly: 24 * 7 - 2 } as const;

/**
 * Deliver pending notification emails for one user as a single message, honoring their frequency setting.
 * Throws on transport failure so the job queue retries; notifications stay `pending` and nothing else changes.
 */
export async function deliverEmail(userId: string, now = new Date()): Promise<{ sent: number; skipped?: string }> {
  const db = await getDb();
  const settings = await getSettings(userId);
  if (!settings.notifications.email) return { sent: 0, skipped: "email disabled" };
  const hours = FREQ_HOURS[settings.notifications.frequency];
  if (hours > 0 && settings.lastDigestAt && now.getTime() - settings.lastDigestAt.getTime() < hours * 3600_000) return { sent: 0, skipped: "not due" };
  const pending = await db.select().from(s.notifications).where(and(eq(s.notifications.userId, userId), eq(s.notifications.emailState, "pending"))).orderBy(s.notifications.createdAt).limit(50);
  if (!pending.length) return { sent: 0, skipped: "nothing pending" };
  const [user] = await db.select({ email: s.users.email, name: s.users.name }).from(s.users).where(eq(s.users.id, userId));
  if (!user) return { sent: 0, skipped: "user gone" };

  const base = process.env.APP_URL || "http://localhost:3000";
  const subject = pending.length === 1 ? pending[0].title : `${pending.length} Stackwell reminders`;
  const body = [`Hi ${user.name},`, "", ...pending.flatMap((n) => [`• ${n.title}`, `  ${n.body}`, n.link ? `  ${base}${n.link}` : "", ""]), `Change what you receive: ${base}/settings#notifications`].join("\n");
  const transport = emailTransport();
  const ids = pending.map((n) => n.id);
  const [out] = await db.insert(s.emailOutbox).values({ userId, toEmail: user.email, subject, body, notificationIds: ids, transport: transport.name }).returning();
  try {
    await transport.send({ to: user.email, subject, text: body });
  } catch (e) {
    await db.update(s.emailOutbox).set({ status: "failed", error: (e as Error).message.slice(0, 300) }).where(eq(s.emailOutbox.id, out.id));
    throw new Error(`Email delivery failed: ${(e as Error).message}`);
  }
  await db.update(s.emailOutbox).set({ status: "sent", sentAt: now }).where(eq(s.emailOutbox.id, out.id));
  await db.update(s.notifications).set({ emailState: "sent" }).where(inArray(s.notifications.id, ids));
  await db.update(s.userSettings).set({ lastDigestAt: now }).where(eq(s.userSettings.userId, userId));
  return { sent: ids.length };
}

export async function recentEmails(userId: string, limit = 10) {
  const db = await getDb();
  return db.select().from(s.emailOutbox).where(eq(s.emailOutbox.userId, userId)).orderBy(desc(s.emailOutbox.createdAt)).limit(limit);
}
