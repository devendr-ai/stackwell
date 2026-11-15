import "server-only";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { NotificationPrefs, RewardPreference } from "@/db/schema";
import { audit } from "@/lib/audit";
import { hashPassword, randomToken, sha256, verifyPassword } from "@/lib/crypto";

export class AuthError extends Error {}

export const DEFAULT_PREFERENCE: RewardPreference = { mode: "max_value", programId: null, boostPct: 10 };
export const DEFAULT_NOTIFICATIONS: NotificationPrefs = {
  inApp: true, email: false, frequency: "daily",
  categories: { offers: true, benefits: true, bonuses: true, payments: true, integrations: true, catalog: false },
  offerLeadDays: 7, benefitLeadDays: 10, bonusLeadDays: 21, paymentLeadDays: 5,
};

const SESSION_DAYS = 30;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normEmail = (e: string) => e.trim().toLowerCase();
const list = (v: string | undefined) => (v ?? "").split(",").map(normEmail).filter(Boolean);
/** When SIGNUP_ALLOWED_EMAILS is set, only those addresses (and admins) may create an account. Unset = open signup. */
export const signupAllowlist = () => list(process.env.SIGNUP_ALLOWED_EMAILS);
const adminEmails = () => (process.env.ADMIN_EMAILS ?? "").split(",").map(normEmail).filter(Boolean);

/** Fixed-window limiter in the database so it holds across instances. */
export async function rateLimit(key: string, max: number, windowSeconds: number): Promise<void> {
  const db = await getDb();
  const cutoff = new Date(Date.now() - windowSeconds * 1000);
  await db.delete(schema.rateLimits).where(and(eq(schema.rateLimits.key, key), lt(schema.rateLimits.windowStart, cutoff)));
  const [row] = await db.insert(schema.rateLimits).values({ key, count: 1 })
    .onConflictDoUpdate({ target: schema.rateLimits.key, set: { count: sql`${schema.rateLimits.count} + 1` } }).returning();
  if (row.count > max) throw new AuthError("Too many attempts. Please wait a few minutes and try again.");
}

export async function signUp(input: { email: string; name: string; password: string }) {
  const email = normEmail(input.email);
  const name = input.name.trim();
  if (!EMAIL_RE.test(email)) throw new AuthError("Enter a valid email address.");
  if (name.length < 1 || name.length > 80) throw new AuthError("Enter your name.");
  const allowed = signupAllowlist();
  if (allowed.length && !allowed.includes(email) && !adminEmails().includes(email)) throw new AuthError("Sign-ups are limited to invited email addresses on this site.");
  if (input.password.length < 10) throw new AuthError("Password must be at least 10 characters.");
  if (input.password.length > 200) throw new AuthError("Password is too long.");
  const db = await getDb();
  const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
  if (existing) throw new AuthError("An account with that email already exists. Sign in instead.");
  const admins = adminEmails();
  const [user] = await db.insert(schema.users).values({ email, name, passwordHash: await hashPassword(input.password), role: admins.includes(email) ? "admin" : "user" }).returning();
  await db.insert(schema.userSettings).values({ userId: user.id, preference: DEFAULT_PREFERENCE, notifications: DEFAULT_NOTIFICATIONS, valuations: {}, spendingProfile: {} });
  await audit({ userId: user.id, actor: "user", action: "account.created" });
  return user;
}

export async function signIn(input: { email: string; password: string; userAgent?: string | null }) {
  const email = normEmail(input.email);
  await rateLimit(`login:${email}`, 8, 15 * 60);
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  // Verify against a dummy hash when the user does not exist so timing does not reveal which emails are registered.
  const ok = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.passwordHash || !ok) throw new AuthError("Email or password is incorrect.");
  // Role follows ADMIN_EMAILS, so an operator can grant or remove editor access without touching the database.
  const shouldBeAdmin = adminEmails().includes(email);
  if (shouldBeAdmin !== (user.role === "admin")) {
    user.role = shouldBeAdmin ? "admin" : "user";
    await db.update(schema.users).set({ role: user.role }).where(eq(schema.users.id, user.id));
    await audit({ userId: user.id, actor: "system", action: shouldBeAdmin ? "account.admin_granted" : "account.admin_removed" });
  }
  const session = await createSession(user.id, input.userAgent);
  await audit({ userId: user.id, actor: "user", action: "session.created" });
  return { user, ...session };
}

export interface GoogleIdentity { sub: string; email: string; name: string }

/**
 * Sign in or sign up with a Google identity whose email Google has verified.
 *  - Known Google subject: sign in.
 *  - Same email as an existing password account: link it. Because Stackwell never verified that account's
 *    email, the old password is removed and every session is revoked, so whoever first registered the
 *    address with a password cannot keep access to an account that now belongs to the Google owner.
 *  - Otherwise: create a new account with no password.
 */
export async function signInWithGoogle(id: GoogleIdentity, userAgent?: string | null) {
  const email = normEmail(id.email);
  if (!id.sub || !EMAIL_RE.test(email)) throw new AuthError("Google did not return a usable account.");
  const db = await getDb();
  let [user] = await db.select().from(schema.users).where(eq(schema.users.googleSub, id.sub));
  let event = "session.created_google";
  if (!user) {
    const [byEmail] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    if (byEmail) {
      if (byEmail.googleSub) throw new AuthError("This email is linked to a different Google account.");
      [user] = await db.update(schema.users).set({ googleSub: id.sub, passwordHash: null }).where(eq(schema.users.id, byEmail.id)).returning();
      await db.delete(schema.sessions).where(eq(schema.sessions.userId, user.id));
      event = "account.google_linked";
    } else {
      const allowed = signupAllowlist();
      if (allowed.length && !allowed.includes(email) && !adminEmails().includes(email)) throw new AuthError("Sign-ups are limited to invited email addresses on this site.");
      const name = id.name.trim().slice(0, 80) || email.split("@")[0];
      [user] = await db.insert(schema.users).values({ email, name, passwordHash: null, googleSub: id.sub, role: adminEmails().includes(email) ? "admin" : "user" }).returning();
      await db.insert(schema.userSettings).values({ userId: user.id, preference: DEFAULT_PREFERENCE, notifications: DEFAULT_NOTIFICATIONS, valuations: {}, spendingProfile: {} });
      event = "account.created_google";
    }
  }
  const shouldBeAdmin = adminEmails().includes(user.email);
  if (shouldBeAdmin !== (user.role === "admin")) {
    user.role = shouldBeAdmin ? "admin" : "user";
    await db.update(schema.users).set({ role: user.role }).where(eq(schema.users.id, user.id));
  }
  const session = await createSession(user.id, userAgent);
  await audit({ userId: user.id, actor: "user", action: event });
  return { user, ...session, linked: event === "account.google_linked", created: event === "account.created_google" };
}

const DUMMY_HASH = "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + Buffer.alloc(64).toString("base64");

export async function createSession(userId: string, userAgent?: string | null) {
  const db = await getDb();
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000);
  await db.insert(schema.sessions).values({ tokenHash: sha256(token), userId, expiresAt, userAgent: userAgent?.slice(0, 200) ?? null });
  return { token, expiresAt };
}

export async function userForToken(token: string | undefined | null) {
  if (!token) return null;
  const db = await getDb();
  const [row] = await db.select({ user: schema.users }).from(schema.sessions).innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.tokenHash, sha256(token)), gt(schema.sessions.expiresAt, new Date())));
  return row?.user ?? null;
}

export async function revokeSession(token: string) {
  const db = await getDb();
  await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, sha256(token)));
}

export async function revokeAllSessions(userId: string) {
  const db = await getDb();
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
  await audit({ userId, actor: "user", action: "session.revoked_all" });
}

export async function changePassword(userId: string, current: string, next: string) {
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!user) throw new AuthError("Account not found.");
  // Accounts created with Google have no password yet; they may set one without a current password.
  if (user.passwordHash && !(await verifyPassword(current, user.passwordHash))) throw new AuthError("Current password is incorrect.");
  if (next.length < 10) throw new AuthError("New password must be at least 10 characters.");
  await db.update(schema.users).set({ passwordHash: await hashPassword(next) }).where(eq(schema.users.id, userId));
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
  await audit({ userId, actor: "user", action: "account.password_changed" });
}

export async function getSettings(userId: string) {
  const db = await getDb();
  const [s] = await db.select().from(schema.userSettings).where(eq(schema.userSettings.userId, userId));
  if (s) return { ...s, notifications: { ...DEFAULT_NOTIFICATIONS, ...s.notifications, categories: { ...DEFAULT_NOTIFICATIONS.categories, ...s.notifications.categories } } };
  const [created] = await db.insert(schema.userSettings).values({ userId, preference: DEFAULT_PREFERENCE, notifications: DEFAULT_NOTIFICATIONS }).returning();
  return created;
}

export async function updateSettings(userId: string, patch: Partial<Pick<typeof schema.userSettings.$inferInsert, "preference" | "valuations" | "notifications" | "spendingProfile">>, what: string) {
  const db = await getDb();
  await getSettings(userId);
  await db.update(schema.userSettings).set({ ...patch, updatedAt: new Date() }).where(eq(schema.userSettings.userId, userId));
  await audit({ userId, actor: "user", action: `settings.${what}_updated` });
}

/** Everything we hold about a user, for portability. Excludes password hash, session tokens, and provider tokens. */
export async function exportUserData(userId: string) {
  const db = await getDb();
  const s = schema;
  const [user] = await db.select({ id: s.users.id, email: s.users.email, name: s.users.name, createdAt: s.users.createdAt }).from(s.users).where(eq(s.users.id, userId));
  const cards = await db.select().from(s.userCards).where(eq(s.userCards.userId, userId));
  const cardIds = cards.map((c) => c.id);
  const connections = await db.select({ id: s.connections.id, providerId: s.connections.providerId, institutionName: s.connections.institutionName, status: s.connections.status, scopes: s.connections.scopes, consentedAt: s.connections.consentedAt, revokedAt: s.connections.revokedAt, lastSyncAt: s.connections.lastSyncAt }).from(s.connections).where(eq(s.connections.userId, userId));
  const benefitStates = cardIds.length ? (await db.select().from(s.benefitState)).filter((b) => cardIds.includes(b.userCardId)) : [];
  await audit({ userId, actor: "user", action: "account.data_exported" });
  return {
    exportedAt: new Date().toISOString(),
    format: "stackwell-export-v1",
    user,
    settings: await getSettings(userId),
    cards,
    benefitStates,
    transactions: await db.select().from(s.transactions).where(eq(s.transactions.userId, userId)),
    offers: await db.select().from(s.offers).where(eq(s.offers.userId, userId)),
    benefitUsage: await db.select().from(s.benefitUsage).where(eq(s.benefitUsage.userId, userId)),
    spendTrackers: await db.select().from(s.spendTrackers).where(eq(s.spendTrackers.userId, userId)),
    connections,
    notifications: await db.select().from(s.notifications).where(eq(s.notifications.userId, userId)),
    auditLog: await db.select().from(s.auditLog).where(eq(s.auditLog.userId, userId)),
  };
}

/** Permanently deletes the account and all dependent rows (FK cascade). Audit rows are kept with the user id removed. */
export async function deleteAccount(userId: string, password: string, revokeConnections: (userId: string) => Promise<void>) {
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!user) throw new AuthError("Account not found.");
  if (user.passwordHash && !(await verifyPassword(password, user.passwordHash))) throw new AuthError("Password is incorrect.");
  await revokeConnections(userId); // revoke provider access before we lose the tokens
  await db.transaction(async (tx) => {
    await tx.update(schema.auditLog).set({ userId: null, meta: {} }).where(eq(schema.auditLog.userId, userId));
    await tx.delete(schema.users).where(eq(schema.users.id, userId));
  });
  await audit({ userId: null, actor: "system", action: "account.deleted" });
}
