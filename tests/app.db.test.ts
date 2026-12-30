import "./setup-db";
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { diffCards, editAndPublish, findConflicts, listChangeRequests, loadCards, publishCard, reviewChangeRequest, runImport, submitCorrection, cardRevisions } from "@/catalog/service";
import { changePassword, deleteAccount, exportUserData, signIn, signInWithGoogle, signUp, updateSettings, userForToken } from "@/services/accounts";
import { addCatalogCard, addCustomCard, addManualTransaction, getWallet, recommendFor, removeCard, setRuleSelection, updateCardDetails, updateManualSnapshot } from "@/services/wallet";
import { createOffer, deleteOffer, listOffers, setOfferStatus } from "@/services/offers";
import { benefitsOverview, createTracker, listTrackers, logBenefitUsage, setBenefitState, updateTracker } from "@/services/benefits";
import { activateOfferViaProvider, connect, listConnections, reconnect, revokeAllConnections, revokeConnection, syncConnection, syncNow } from "@/integrations/service";
import { sandboxControl } from "@/integrations/sandbox";
import { enqueue, PermanentJobError, runDueJobs } from "@/jobs/queue";
import { handlers, scheduleRecurring } from "@/jobs/handlers";
import { deliverEmail, listNotifications, notify, scanReminders } from "@/notifications/service";
import { setEmailTransportForTests } from "@/notifications/email";
import { walletAnalytics } from "@/services/analytics";
import { addDays, today } from "@/domain/dates";
import { decrypt, encrypt } from "@/lib/crypto";

const s = schema;
let n = 0;
async function newUser() {
  const u = await signUp({ email: `user${++n}-${Date.now()}@example.test`, name: `User ${n}`, password: "correct horse battery" });
  return u.id;
}

describe("authentication", () => {
  it("hashes passwords, issues opaque sessions, and rejects bad credentials", async () => {
    const email = `auth-${Date.now()}@example.test`;
    const u = await signUp({ email, name: "A", password: "correct horse battery" });
    const db = await getDb();
    const [row] = await db.select().from(s.users).where(eq(s.users.id, u.id));
    expect(row.passwordHash).toMatch(/^scrypt\$/);
    expect(row.passwordHash).not.toContain("correct horse");
    const { token } = await signIn({ email: email.toUpperCase(), password: "correct horse battery" });
    expect((await userForToken(token))?.id).toBe(u.id);
    const [sess] = await db.select().from(s.sessions).where(eq(s.sessions.userId, u.id));
    expect(sess.tokenHash).not.toBe(token); // only a hash of the token is stored
    await expect(signIn({ email, password: "wrong password!!" })).rejects.toThrow(/incorrect/);
    await expect(signIn({ email: "nobody@example.test", password: "whatever12345" })).rejects.toThrow(/incorrect/);
    expect(await userForToken("forged-token")).toBeNull();
  });

  it("signs in with Google: creates, reuses, and safely links accounts", async () => {
    const db = await getDb();
    const email = `g-${Date.now()}@example.test`;
    const first = await signInWithGoogle({ sub: "sub-1-" + email, email: email.toUpperCase(), name: "Gee" });
    expect(first).toMatchObject({ created: true, linked: false });
    expect(first.user).toMatchObject({ email, passwordHash: null, name: "Gee" });
    expect((await userForToken(first.token))?.id).toBe(first.user.id);
    // Same Google account again, even if its email changed, is the same user.
    const again = await signInWithGoogle({ sub: "sub-1-" + email, email: "renamed-" + email, name: "Gee" });
    expect(again).toMatchObject({ created: false, linked: false });
    expect(again.user.id).toBe(first.user.id);
    // No password: email sign-in is impossible until one is set, and one can be set without a current password.
    await expect(signIn({ email, password: "" })).rejects.toThrow(/incorrect/);
    await changePassword(first.user.id, "", "a brand new password");
    expect((await signIn({ email, password: "a brand new password" })).user.id).toBe(first.user.id);

    // Linking: an existing password account with the same (never verified) email loses its password and sessions.
    const victim = `victim-${Date.now()}@example.test`;
    const squatter = await signUp({ email: victim, name: "Squatter", password: "attacker knows this" });
    const squatSession = await signIn({ email: victim, password: "attacker knows this" });
    const linked = await signInWithGoogle({ sub: "sub-2-" + victim, email: victim, name: "Real Owner" });
    expect(linked).toMatchObject({ linked: true, created: false });
    expect(linked.user.id).toBe(squatter.id);
    expect(await userForToken(squatSession.token)).toBeNull();
    await expect(signIn({ email: victim, password: "attacker knows this" })).rejects.toThrow(/incorrect/);
    // A different Google account cannot take over an email that is already linked.
    await expect(signInWithGoogle({ sub: "sub-3-other", email: victim, name: "X" })).rejects.toThrow(/different Google account/);
    // Passwordless accounts can be deleted with the typed confirmation alone.
    await deleteAccount(linked.user.id, "", async () => {});
    expect(await db.select().from(s.users).where(eq(s.users.id, linked.user.id))).toHaveLength(0);

    process.env.SIGNUP_ALLOWED_EMAILS = "someone@example.test";
    try { await expect(signInWithGoogle({ sub: "sub-4", email: "outsider@example.test", name: "O" })).rejects.toThrow(/invited/); } finally { delete process.env.SIGNUP_ALLOWED_EMAILS; }
  });

  it("limits sign-up to invited addresses when an allowlist is set", async () => {
    process.env.SIGNUP_ALLOWED_EMAILS = "Invited@Example.test, other@example.test";
    try {
      await expect(signUp({ email: "stranger@example.test", name: "S", password: "correct horse battery" })).rejects.toThrow(/invited/);
      expect((await signUp({ email: "invited@example.test", name: "I", password: "correct horse battery" })).email).toBe("invited@example.test");
    } finally { delete process.env.SIGNUP_ALLOWED_EMAILS; }
  });

  it("enforces password length, unique email, and login rate limits", async () => {
    await expect(signUp({ email: "short@example.test", name: "S", password: "short" })).rejects.toThrow(/at least 10/);
    const email = `dupe-${Date.now()}@example.test`;
    await signUp({ email, name: "D", password: "correct horse battery" });
    await expect(signUp({ email, name: "D2", password: "correct horse battery" })).rejects.toThrow(/already exists/);
    let limited = false;
    for (let i = 0; i < 12; i++) await signIn({ email, password: "bad password xx" }).catch((e) => { if (/Too many/.test(e.message)) limited = true; });
    expect(limited).toBe(true);
  });
});

describe("authorization boundaries", () => {
  it("never lets one user read or change another user's data", async () => {
    const [alice, mallory] = [await newUser(), await newUser()];
    const card = await addCatalogCard(alice, "amex-gold", { openedOn: "2024-03-20" });
    const offer = await createOffer(alice, { userCardId: card.id, merchant: "Starbucks", rewardKind: "percent", rewardValue: 10, maxRewardCents: null, minSpendCents: null, expiresOn: null, terms: null, activated: false, reminderDays: null });
    const tracker = await createTracker(alice, { userCardId: card.id, kind: "welcome_bonus", title: "Bonus", rewardAmount: 60000, rewardUnit: "points", spendRequiredCents: 400000, manualSpentCents: 0, startOn: today(), deadline: addDays(today(), 90) });
    const { connectionId } = await connect(alice, "sandbox", "sbx_harbor", ["accounts", "balances", "transactions"]);

    expect(await getWallet(mallory)).toHaveLength(0);
    expect(await listOffers(mallory)).toHaveLength(0);
    expect(await listConnections(mallory)).toHaveLength(0);
    const nf = /not found/i;
    await expect(updateCardDetails(mallory, card.id, { nickname: "mine now" })).rejects.toThrow(nf);
    await expect(removeCard(mallory, card.id)).rejects.toThrow(nf);
    await expect(updateManualSnapshot(mallory, card.id, { creditLimitCents: 1, balanceCents: 1, statementBalanceCents: 1, minimumPaymentCents: 1, dueDate: null, autopay: "off", rewardBalance: 1 })).rejects.toThrow(nf);
    await expect(addManualTransaction(mallory, card.id, { postedOn: today(), merchant: "X", category: "dining", amountCents: 100 })).rejects.toThrow(nf);
    await expect(setRuleSelection(mallory, card.id, "dining", ["dining"], null)).rejects.toThrow(nf);
    await expect(createOffer(mallory, { userCardId: card.id, merchant: "X", rewardKind: "percent", rewardValue: 5, maxRewardCents: null, minSpendCents: null, expiresOn: null, terms: null, activated: false, reminderDays: null })).rejects.toThrow(nf);
    await expect(setOfferStatus(mallory, offer.id, "used")).rejects.toThrow(nf);
    await expect(deleteOffer(mallory, offer.id)).rejects.toThrow(nf);
    await expect(logBenefitUsage(mallory, card.id, "dining-credit", { usedOn: today(), amountCents: 500 })).rejects.toThrow(nf);
    await expect(setBenefitState(mallory, card.id, "dining-credit", { enrolled: true })).rejects.toThrow(nf);
    await expect(updateTracker(mallory, tracker.id, { status: "earned" })).rejects.toThrow(nf);
    await expect(syncNow(mallory, connectionId)).rejects.toThrow(nf);
    await expect(revokeConnection(mallory, connectionId, true)).rejects.toThrow(nf);
    await expect(reconnect(mallory, connectionId)).rejects.toThrow(nf);
    await expect(activateOfferViaProvider(mallory, offer.id)).rejects.toThrow(nf);

    // Alice's data is untouched.
    expect((await getWallet(alice)).find((w) => w.uc.id === card.id)?.uc.nickname).toBeNull();
    expect((await listOffers(alice)).find((o) => o.id === offer.id)?.state).toBe("available");
    const exported = await exportUserData(mallory);
    expect(JSON.stringify(exported)).not.toContain(card.id);
  });

  it("exports without secrets and deletes everything on account deletion", async () => {
    const userId = await newUser();
    const card = await addCatalogCard(userId, "citi-double-cash");
    await connect(userId, "sandbox", "sbx_harbor", ["accounts", "balances", "transactions", "offers_read"]);
    const dump = JSON.stringify(await exportUserData(userId));
    expect(dump).toContain(card.id);
    expect(dump).not.toMatch(/passwordHash|accessTokenEnc|scrypt\$|tokenHash/);
    await expect(deleteAccount(userId, "wrong password xx", revokeAllConnections)).rejects.toThrow(/incorrect/);
    await deleteAccount(userId, "correct horse battery", revokeAllConnections);
    const db = await getDb();
    for (const t of [s.userCards, s.transactions, s.offers, s.connections, s.notifications]) expect(await db.select().from(t).where(eq(t.userId, userId))).toHaveLength(0);
    expect(await db.select().from(s.auditLog).where(eq(s.auditLog.userId, userId))).toHaveLength(0);
  });
});

describe("wallet and recommendations", () => {
  it("rejects full card numbers and stores only last 4", async () => {
    const userId = await newUser();
    await expect(addCatalogCard(userId, "amex-gold", { nickname: "4111 1111 1111 1111" })).rejects.toThrow(/never stores card numbers/);
    await expect(addCatalogCard(userId, "amex-gold", { last4: "4111111111111111" })).rejects.toThrow(/four digits/);
    const c = await addCatalogCard(userId, "amex-gold", { last4: "1005" });
    expect(c.last4).toBe("1005");
  });

  it("recommends using catalog rules, user valuations, selections, and transaction-based caps", async () => {
    const userId = await newUser();
    const gold = await addCatalogCard(userId, "amex-gold");
    const cash = await addCatalogCard(userId, "citi-double-cash");
    const custom = await addCustomCard(userId, { name: "Local CU Card", issuerName: "Local CU", programId: "cash", annualFeeCents: 0, network: "Visa", baseRate: 1, bonuses: [{ category: "gas", multiplier: 4 }] });
    const dining = await recommendFor(userId, { amountCents: 10000, category: "dining", date: today() });
    expect(dining.result.best?.cardId).toBe(gold.id); // 4x × 1.2¢ = 4.8%
    expect(dining.result.best?.dataQuality).toBe("verified");
    expect(dining.result.best?.assumptions.join(" ")).not.toMatch(/unverified sample/);
    expect((await recommendFor(userId, { amountCents: 10000, category: "gas", date: today() })).result.best?.cardId).toBe(custom.id);
    expect((await recommendFor(userId, { amountCents: 10000, category: "utilities", date: today() })).result.best?.cardId).toBe(cash.id);

    await updateSettings(userId, { valuations: { amex_mr: 0.4 } }, "valuations");
    expect((await recommendFor(userId, { amountCents: 10000, category: "dining", date: today() })).result.best?.cardId).toBe(cash.id);

    const bce = await addCatalogCard(userId, "amex-blue-cash-everyday");
    await addManualTransaction(userId, bce.id, { postedOn: today(), merchant: "Kroger", category: "groceries", amountCents: 599000 });
    const groc = await recommendFor(userId, { amountCents: 10000, category: "groceries", date: today() });
    const bceEval = groc.result.ranked.find((r) => r.cardId === bce.id)!;
    expect(bceEval.segments).toHaveLength(2); // only $10 of the $6,000 cap is left
    expect(bceEval.rewardValueCents).toBeCloseTo(10 * 3 + 90 * 1);
  });

  it("excludes inactive cards and keeps manual edits off synced cards", async () => {
    const userId = await newUser();
    const c = await addCatalogCard(userId, "citi-double-cash");
    await updateCardDetails(userId, c.id, { isActive: false });
    expect((await recommendFor(userId, { amountCents: 5000, category: "other", date: today() })).result.best).toBeNull();
    await connect(userId, "sandbox", "sbx_harbor", ["accounts", "balances"]);
    const synced = (await getWallet(userId)).find((w) => w.uc.dataSource === "sandbox")!;
    await expect(updateManualSnapshot(userId, synced.uc.id, { creditLimitCents: 1, balanceCents: 1, statementBalanceCents: 1, minimumPaymentCents: 1, dueDate: null, autopay: "off", rewardBalance: 0 })).rejects.toThrow(/synced from a connection/);
  });
});

describe("benefit tracking", () => {
  it("records usage, enforces enrollment, and tracks spend toward a bonus", async () => {
    const userId = await newUser();
    const gold = await addCatalogCard(userId, "amex-gold", { openedOn: "2024-03-20" });
    const find = async (key: string) => (await benefitsOverview(userId)).find((b) => b.benefit.key === key)!;
    expect((await find("dining-credit")).status.available).toBe(false); // enrollment required
    await setBenefitState(userId, gold.id, "dining-credit", { enrolled: true });
    expect((await find("dining-credit")).status).toMatchObject({ available: true, remainingCents: 1000 });
    await logBenefitUsage(userId, gold.id, "dining-credit", { usedOn: today(), amountCents: 600 });
    expect((await find("dining-credit")).status).toMatchObject({ usedCents: 600, remainingCents: 400 });
    await expect(logBenefitUsage(userId, gold.id, "dining-credit", { usedOn: addDays(today(), 3), amountCents: 100 })).rejects.toThrow(/future/);
    await expect(logBenefitUsage(userId, gold.id, "no-such-benefit", { usedOn: today(), amountCents: 100 })).rejects.toThrow(/not found/i);

    const t = await createTracker(userId, { userCardId: gold.id, kind: "welcome_bonus", title: "Welcome bonus", rewardAmount: 60000, rewardUnit: "points", spendRequiredCents: 400000, manualSpentCents: 100000, startOn: addDays(today(), -10), deadline: addDays(today(), 80) });
    await addManualTransaction(userId, gold.id, { postedOn: today(), merchant: "Chipotle", category: "dining", amountCents: 50000 });
    const view = (await listTrackers(userId)).find((x) => x.tracker.id === t.id)!;
    expect(view).toMatchObject({ spentCents: 150000, remainingCents: 250000, state: "in_progress" });
  });
});

describe("integrations: sync, failure, retry, revocation", () => {
  beforeEach(() => sandboxControl.reset());

  it("connects with explicit consent, encrypts the token, and labels data as sandbox", async () => {
    const userId = await newUser();
    await expect(connect(userId, "sandbox", "sbx_harbor", ["balances"])).rejects.toThrow(/Account list access is required/);
    await expect(connect(userId, "plaid", "any", ["accounts"])).rejects.toThrow(/not available yet/);
    const r = await connect(userId, "sandbox", "sbx_harbor", ["accounts", "balances", "transactions", "offers_read"]);
    expect(r).toMatchObject({ accountsAdded: 2, firstSync: { ok: true } });
    const db = await getDb();
    const [conn] = await db.select().from(s.connections).where(eq(s.connections.id, r.connectionId));
    expect(conn.accessTokenEnc).toMatch(/^v1\./);
    expect(conn.accessTokenEnc).not.toContain("sbx.");
    expect(decrypt(conn.accessTokenEnc!)).toMatch(/^sbx\./);
    expect(conn.scopes).toEqual(["accounts", "balances", "transactions", "offers_read"]);
    const wallet = await getWallet(userId);
    expect(wallet.every((w) => w.uc.dataSource === "sandbox" && w.uc.lastSyncedAt && w.uc.balanceCents != null)).toBe(true);
    expect(wallet.every((w) => w.uc.rewardBalance == null)).toBe(true); // rewards scope not granted
    const txns = await db.select().from(s.transactions).where(eq(s.transactions.userId, userId));
    expect(txns.length).toBeGreaterThan(20);
    expect(txns.every((t) => t.source === "sandbox")).toBe(true);
    expect((await listOffers(userId)).every((o) => o.source === "sandbox")).toBe(true);
    const listed = await listConnections(userId);
    expect(listed[0]).not.toHaveProperty("accessTokenEnc");
    expect(listed[0].health).toBe("healthy");
  });

  it("is idempotent: syncing again adds no duplicate transactions or offers", async () => {
    const userId = await newUser();
    const { connectionId } = await connect(userId, "sandbox", "sbx_harbor", ["accounts", "balances", "transactions", "offers_read"]);
    const db = await getDb();
    const count = async () => [(await db.select().from(s.transactions).where(eq(s.transactions.userId, userId))).length, (await db.select().from(s.offers).where(eq(s.offers.userId, userId))).length];
    const before = await count();
    const again = await syncConnection(connectionId, "manual");
    expect(again).toMatchObject({ ok: true, stats: { transactionsAdded: 0, offersAdded: 0 } });
    expect(await count()).toEqual(before);
  });

  it("keeps the last good data on a transient failure and recovers on retry through the job queue", async () => {
    const userId = await newUser();
    const first = await connect(userId, "sandbox", "sbx_tidewater", ["accounts", "balances", "transactions"]);
    expect(first.firstSync).toMatchObject({ ok: false, retryable: true });
    let conn = (await listConnections(userId))[0];
    expect(conn).toMatchObject({ status: "error", failureCount: 1, health: "error" });
    expect(conn.lastError).toMatch(/Temporary error/);

    await enqueue("connection.sync", { connectionId: first.connectionId }, { key: `test-sync-${first.connectionId}` });
    expect(await runDueJobs(handlers)).toMatchObject({ succeeded: 1 }); // attempt 2 succeeds
    conn = (await listConnections(userId))[0];
    expect(conn).toMatchObject({ status: "active", failureCount: 0, lastError: null, health: "healthy" });
    const card = (await getWallet(userId))[0];
    const goodBalance = card.uc.balanceCents;
    expect(goodBalance).not.toBeNull();

    // Next sync fails again: the job is re-queued with backoff, and stored data is unchanged.
    await enqueue("connection.sync", { connectionId: first.connectionId }, { key: `test-sync2-${first.connectionId}` });
    expect(await runDueJobs(handlers)).toMatchObject({ retried: 1, succeeded: 0 });
    const db = await getDb();
    const [job] = await db.select().from(s.jobs).where(eq(s.jobs.idempotencyKey, `test-sync2-${first.connectionId}`));
    expect(job).toMatchObject({ status: "queued", attempts: 1 });
    expect(job.runAt.getTime()).toBeGreaterThan(Date.now() + 20_000);
    expect((await getWallet(userId))[0].uc.balanceCents).toBe(goodBalance);
    expect(await runDueJobs(handlers)).toMatchObject({ claimed: 0 }); // not due until backoff elapses
    expect(await runDueJobs(handlers, 20, new Date(Date.now() + 60_000))).toMatchObject({ succeeded: 1 });
  });

  it("stops retrying and asks the user to reconnect when consent expires", async () => {
    const userId = await newUser();
    const { connectionId } = await connect(userId, "sandbox", "sbx_northgate", ["accounts", "balances", "transactions"]);
    await enqueue("connection.sync", { connectionId }, { key: `test-reauth-${connectionId}` });
    expect(await runDueJobs(handlers)).toMatchObject({ dead: 1, retried: 0 });
    const conn = (await listConnections(userId))[0];
    expect(conn).toMatchObject({ status: "reauth_required", health: "reauth_required" });
    expect((await listNotifications(userId)).some((x) => x.category === "integrations" && /Reconnect/.test(x.title))).toBe(true);
    await expect(syncNow(userId, connectionId)).rejects.toThrow(/Reconnect/);
    expect(await reconnect(userId, connectionId)).toMatchObject({ ok: true });
    expect((await listConnections(userId))[0].status).toBe("active");
  });

  it("survives an outage with no partial writes", async () => {
    const userId = await newUser();
    const r = await connect(userId, "sandbox", "sbx_summit", ["accounts", "balances", "transactions"]);
    expect(r.firstSync).toMatchObject({ ok: false, retryable: true });
    const card = (await getWallet(userId))[0];
    expect(card.uc).toMatchObject({ balanceCents: null, lastSyncedAt: null });
    expect((await listConnections(userId))[0].health).toBe("error");
  });

  it("revocation destroys the token, stops syncing, and optionally deletes synced data", async () => {
    const userId = await newUser();
    const { connectionId } = await connect(userId, "sandbox", "sbx_harbor", ["accounts", "balances", "transactions", "offers_read", "offers_activate"]);
    const offer = (await listOffers(userId)).find((o) => o.state === "available")!;
    await activateOfferViaProvider(userId, offer.id);
    expect((await listOffers(userId)).find((o) => o.id === offer.id)?.state).toBe("activated");

    await revokeConnection(userId, connectionId, true);
    const db = await getDb();
    const [conn] = await db.select().from(s.connections).where(eq(s.connections.id, connectionId));
    expect(conn).toMatchObject({ status: "revoked", accessTokenEnc: null });
    expect(conn.revokedAt).toBeInstanceOf(Date);
    expect(await db.select().from(s.transactions).where(eq(s.transactions.userId, userId))).toHaveLength(0);
    expect(await listOffers(userId)).toHaveLength(0);
    expect((await getWallet(userId)).every((w) => w.uc.dataSource === "manual")).toBe(true);
    expect(await syncConnection(connectionId, "scheduled")).toMatchObject({ ok: false, retryable: false });
    await expect(syncNow(userId, connectionId)).rejects.toThrow(/revoked/);
    const actions = (await db.select().from(s.auditLog).where(eq(s.auditLog.userId, userId))).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["connection.consent_granted", "connection.sync_succeeded", "offer.activated_via_provider", "connection.consent_revoked"]));
  });

  it("refuses provider activation without the scope or for manual offers", async () => {
    const userId = await newUser();
    await connect(userId, "sandbox", "sbx_harbor", ["accounts", "offers_read"]);
    const offer = (await listOffers(userId))[0];
    await expect(activateOfferViaProvider(userId, offer.id)).rejects.toThrow(/not granted permission/);
    const card = (await getWallet(userId))[0];
    const manual = await createOffer(userId, { userCardId: card.uc.id, merchant: "Nike", rewardKind: "percent", rewardValue: 5, maxRewardCents: null, minSpendCents: null, expiresOn: null, terms: null, activated: false, reminderDays: null });
    await expect(activateOfferViaProvider(userId, manual.id)).rejects.toThrow(/entered manually/);
  });
});

describe("jobs and notifications", () => {
  it("deduplicates jobs by idempotency key and dead-letters after max attempts", async () => {
    expect(await enqueue("test.count", {}, { key: "same-key" })).toBe(true);
    expect(await enqueue("test.count", {}, { key: "same-key" })).toBe(false);
    let runs = 0;
    expect(await runDueJobs({ "test.count": async () => { runs++; } })).toMatchObject({ succeeded: 1 });
    expect(await runDueJobs({ "test.count": async () => { runs++; } })).toMatchObject({ claimed: 0 });
    expect(runs).toBe(1);

    await enqueue("test.fail", {}, { key: "fail-key", maxAttempts: 2 });
    const failing = { "test.fail": async () => { throw new Error("boom"); } };
    expect(await runDueJobs(failing)).toMatchObject({ retried: 1 });
    expect(await runDueJobs(failing, 20, new Date(Date.now() + 3600_000))).toMatchObject({ dead: 1 });
    await enqueue("test.perm", {}, { key: "perm-key" });
    expect(await runDueJobs({ "test.perm": async () => { throw new PermanentJobError("never"); } })).toMatchObject({ dead: 1 });
    await enqueue("test.unknown", {}, { key: "unknown-key", maxAttempts: 1 });
    expect(await runDueJobs({})).toMatchObject({ dead: 1 });
  });

  it("schedules each recurring unit once per time bucket", async () => {
    await newUser();
    const now = new Date("2030-01-01T00:00:00Z");
    expect(await scheduleRecurring(now)).toBeGreaterThan(0);
    expect(await scheduleRecurring(now)).toBe(0);
  });

  it("creates each reminder once and respects category preferences", async () => {
    const userId = await newUser();
    const card = await addCatalogCard(userId, "citi-double-cash");
    await createOffer(userId, { userCardId: card.id, merchant: "Nike", rewardKind: "percent", rewardValue: 10, maxRewardCents: null, minSpendCents: null, expiresOn: addDays(today(), 3), terms: null, activated: true, reminderDays: null });
    await createTracker(userId, { userCardId: card.id, kind: "welcome_bonus", title: "Welcome bonus", rewardAmount: 200, rewardUnit: "cash", spendRequiredCents: 150000, manualSpentCents: 0, startOn: addDays(today(), -80), deadline: addDays(today(), 10) });
    await updateManualSnapshot(userId, card.id, { creditLimitCents: 500000, balanceCents: 80000, statementBalanceCents: 60000, minimumPaymentCents: 4000, dueDate: addDays(today(), 2), autopay: "off", rewardBalance: null });
    // Shopping offers never alert; the expiring Nike offer stays on the Offers page only.
    expect(await scanReminders(userId)).toBe(2);
    expect(await scanReminders(userId)).toBe(0);
    const list = await listNotifications(userId);
    expect(list.map((x) => x.category).sort()).toEqual(["bonuses", "payments"]);

    const other = await newUser();
    const c2 = await addCatalogCard(other, "citi-double-cash");
    await createOffer(other, { userCardId: c2.id, merchant: "Nike", rewardKind: "percent", rewardValue: 10, maxRewardCents: null, minSpendCents: null, expiresOn: addDays(today(), 3), terms: null, activated: true, reminderDays: null });
    const { getSettings } = await import("@/services/accounts");
    const st = await getSettings(other);
    await updateSettings(other, { notifications: { ...st.notifications, categories: { ...st.notifications.categories, offers: false } } }, "notifications");
    expect(await scanReminders(other)).toBe(0);
  });

  it("alerts on card benefits: new monthly credits and credits that need enrollment", async () => {
    const userId = await newUser();
    await addCatalogCard(userId, "amex-gold");
    await scanReminders(userId, "2027-02-02");
    const titles = (await listNotifications(userId)).map((n) => n.title);
    expect(titles).toContain("New $10 Monthly Uber Cash for Feb 2027");
    expect(titles).toContain("Enroll to use your $10 Monthly dining credit");
    expect(titles.some((t) => /offer expires/.test(t))).toBe(false);
    const before = titles.length;
    await scanReminders(userId, "2027-02-03");
    expect((await listNotifications(userId)).length).toBe(before);
  });

  it("isolates email failures from notifications and financial data", async () => {
    const userId = await newUser();
    const card = await addCatalogCard(userId, "citi-double-cash");
    await updateManualSnapshot(userId, card.id, { creditLimitCents: 500000, balanceCents: 80000, statementBalanceCents: 60000, minimumPaymentCents: 4000, dueDate: addDays(today(), 2), autopay: "off", rewardBalance: null });
    const { getSettings } = await import("@/services/accounts");
    const st = await getSettings(userId);
    await updateSettings(userId, { notifications: { ...st.notifications, email: true, frequency: "instant" } }, "notifications");
    await notify(userId, { category: "payments", title: "Payment due", body: "Test", dedupeKey: "t1" });

    setEmailTransportForTests({ name: "broken", simulated: true, send: async () => { throw new Error("SMTP down"); } });
    await expect(deliverEmail(userId)).rejects.toThrow(/SMTP down/);
    let [note] = await listNotifications(userId);
    expect(note.emailState).toBe("pending"); // still there, still pending
    expect((await getWallet(userId))[0].uc.balanceCents).toBe(80000);

    const sent: string[] = [];
    setEmailTransportForTests({ name: "memory", simulated: true, send: async (m) => { sent.push(m.subject); } });
    expect(await deliverEmail(userId)).toMatchObject({ sent: 1 });
    [note] = await listNotifications(userId);
    expect(note.emailState).toBe("sent");
    expect(sent).toEqual(["Payment due"]);
    expect(await deliverEmail(userId)).toMatchObject({ sent: 0 });
    setEmailTransportForTests(null);
  });
});

describe("catalog operations", () => {
  it("publishes the sample catalog with provenance and version history", async () => {
    const cards = await loadCards();
    expect(cards.length).toBeGreaterThan(15);
    expect(cards.every((c) => c.sourceId === "stackwell-sample" && c.version >= 1)).toBe(true);
    expect(cards.filter((c) => c.verification === "verified").every((c) => !!c.sourceUrl && !!c.lastReviewed)).toBe(true);
  });

  it("ships a newer built-in review automatically, without overwriting other sources or later editor reviews", async () => {
    const db = await getDb();
    const g = globalThis as unknown as { __stackwellCatalogSeed?: Promise<void> };
    const reseed = async () => { g.__stackwellCatalogSeed = undefined; const { ensureCatalog } = await import("@/catalog/service"); await ensureCatalog(); };
    const [before] = await loadCards(["wells-fargo-active-cash"]);
    // Simulate a database still holding the older, unreviewed built-in version.
    await db.update(s.catalogCards).set({ lastReviewed: null, verification: "unverified", annualFeeCents: 4200 }).where(eq(s.catalogCards.id, before.id));
    // A card an editor reviewed later, and a card replaced by another source, must both be left alone.
    await db.update(s.catalogCards).set({ lastReviewed: "2099-01-01", annualFeeCents: 1100 }).where(eq(s.catalogCards.id, "capital-one-quicksilver"));
    await db.insert(s.catalogSources).values({ id: "other-source", name: "Other source", license: "CC0-1.0", licenseStatus: "permitted", enabled: true }).onConflictDoNothing();
    await db.update(s.catalogCards).set({ sourceId: "other-source", lastReviewed: null, annualFeeCents: 2200 }).where(eq(s.catalogCards.id, "capital-one-venture"));
    await reseed();
    const after = new Map((await loadCards(["wells-fargo-active-cash", "capital-one-quicksilver", "capital-one-venture"])).map((c) => [c.id, c]));
    expect(after.get("wells-fargo-active-cash")).toMatchObject({ annualFeeCents: 0, verification: "verified", version: before.version + 1 });
    expect(after.get("capital-one-quicksilver")!.annualFeeCents).toBe(1100);
    expect(after.get("capital-one-venture")).toMatchObject({ annualFeeCents: 2200, sourceId: "other-source" });
    await reseed();
    expect((await loadCards(["wells-fargo-active-cash"]))[0].version).toBe(before.version + 1); // idempotent
    // restore for later tests
    await db.update(s.catalogCards).set({ lastReviewed: null, sourceId: "stackwell-sample" }).where(eq(s.catalogCards.id, "capital-one-quicksilver"));
    await db.update(s.catalogCards).set({ lastReviewed: null, sourceId: "stackwell-sample" }).where(eq(s.catalogCards.id, "capital-one-venture"));
    await reseed();
  });

  it("blocks the unlicensed source and queues nothing", async () => {
    await expect(runImport("fuermosi777-rewards", null)).rejects.toThrow(/Disabled/);
    expect((await listChangeRequests("pending")).filter((c) => c.sourceId === "fuermosi777-rewards")).toHaveLength(0);
  });

  it("re-importing an unchanged source queues nothing", async () => {
    const r = await runImport("stackwell-sample", null);
    expect(r).toMatchObject({ queued: 0 });
    expect(r.unchanged).toBeGreaterThan(15);
  });

  it("holds proposed changes in review, flags conflicts, and versions on approval", async () => {
    const admin = await newUser();
    const [current] = await loadCards(["citi-double-cash"]);
    const { version: _v, publishedAt: _p, ...plain } = current;
    void _v; void _p;
    const proposed = { ...plain, sourceId: "other-source", verification: "community" as const, annualFeeCents: 9500, lastReviewed: "2026-10-01" };
    expect(diffCards(current, proposed)).toEqual(["Annual fee: $0 → $95"]);
    expect(findConflicts(current, proposed).join(" ")).toMatch(/different source/);
    const db = await getDb();
    await db.insert(s.catalogSources).values({ id: "other-source", name: "Other source", license: "CC0-1.0", licenseStatus: "permitted", enabled: true }).onConflictDoNothing();
    const [cr] = await db.insert(s.changeRequests).values({ kind: "import", sourceId: "other-source", cardId: current.id, proposed, changes: diffCards(current, proposed), conflicts: findConflicts(current, proposed) }).returning();
    expect((await loadCards([current.id]))[0].annualFeeCents).toBe(0); // not live until approved
    await reviewChangeRequest(cr.id, admin, "approve");
    const [after] = await loadCards([current.id]);
    expect(after).toMatchObject({ annualFeeCents: 9500, version: current.version + 1, sourceId: "other-source" });
    await expect(reviewChangeRequest(cr.id, admin, "approve")).rejects.toThrow(/not pending/);
    const revs = await cardRevisions(current.id);
    expect(revs.map((r) => r.version)).toEqual([after.version, current.version]);
    await publishCard(plain, "Restore", admin);
  });

  it("lets an editor flag a rule so the engine stops counting it", async () => {
    const admin = await newUser();
    const userId = await newUser();
    const card = await addCatalogCard(userId, "capital-one-savor");
    const before = await recommendFor(userId, { amountCents: 10000, category: "dining", date: today() });
    expect(before.result.best?.rewardValueCents).toBeCloseTo(300);
    await editAndPublish("capital-one-savor", { annualFeeCents: 0, status: "active", verification: "flagged", lastReviewed: today(), sourceUrl: null, rules: { everyday: { multiplier: 3, verification: "flagged" } }, benefits: {}, summary: "Conflicting reports on dining rate" }, admin);
    const after = await recommendFor(userId, { amountCents: 10000, category: "dining", date: today() });
    expect(after.result.best?.cardId).toBe(card.id);
    expect(after.result.best?.rewardValueCents).toBeCloseTo(100);
    expect(after.result.best?.exclusions.join(" ")).toMatch(/flagged/);
  });

  it("accepts user corrections into the review queue only", async () => {
    const userId = await newUser();
    await expect(submitCorrection(userId, "amex-gold", "wrong")).rejects.toThrow(/Describe/);
    await submitCorrection(userId, "amex-gold", "Annual fee changed; see the issuer's pricing page.");
    const pending = await listChangeRequests("pending");
    expect(pending.some((c) => c.kind === "correction" && c.cardId === "amex-gold" && c.submittedBy === userId)).toBe(true);
  });
});

describe("analytics and crypto", () => {
  it("computes net value as rewards + recorded benefits − prorated fees", async () => {
    const userId = await newUser();
    const card = await addCatalogCard(userId, "amex-blue-cash-preferred", { openedOn: "2020-01-01" });
    await addManualTransaction(userId, card.id, { postedOn: today(), merchant: "Netflix", category: "streaming", amountCents: 2000 });
    await setBenefitState(userId, card.id, "streaming-credit", { enrolled: true });
    await logBenefitUsage(userId, card.id, "streaming-credit", { usedOn: today(), amountCents: 1000 });
    const a = await walletAnalytics(userId, addDays(today(), -29), today());
    expect(a.totals.rewardsCents).toBeCloseTo(120); // 6% of $20
    expect(a.totals.benefitsCents).toBe(1000);
    expect(a.totals.feeCents).toBeCloseTo((9500 * 30) / 365);
    expect(a.totals.netCents).toBeCloseTo(120 + 1000 - (9500 * 30) / 365);
  });

  it("round-trips encrypted fields and rejects tampering", () => {
    const blob = encrypt("secret-token");
    expect(blob).not.toContain("secret-token");
    expect(decrypt(blob)).toBe("secret-token");
    const parts = blob.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decrypt(parts.join("."))).toThrow();
  });
});
