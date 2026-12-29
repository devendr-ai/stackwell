import "./setup-db";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { loadCards } from "@/catalog/service";
import { completePlaidLink, completePlaidUpdate, issuerCards, listConnections, matchCatalogCard, narrowByProgram, plaidLinkToken, revokeConnection, syncConnection, syncNow } from "@/integrations/service";
import { signUp } from "@/services/accounts";
import { addCatalogCard, getWallet, identifyCard, mergeLinkedCard, updateCardDetails } from "@/services/wallet";
import { logBenefitUsage, setBenefitState } from "@/services/benefits";
import { decrypt } from "@/lib/crypto";

const s = schema;

/* A small fake of Plaid's API, enough to drive the whole flow. */
const calls: { path: string; body: Record<string, unknown> }[] = [];
let failNext: { path: string; code: string; type?: string } | null = null;
let syncPages: Record<string, { added: unknown[]; modified: unknown[]; removed: { transaction_id: string }[]; next_cursor: string; has_more: boolean }> = {};

const credit = (account_id: string, name: string, mask: string, current: number, limit: number) => ({ account_id, name, official_name: name, mask, type: "credit", subtype: "credit card", balances: { current, limit } });
const ACCOUNTS = [
  credit("acc-amex", "Amex Gold", "1005", 250, 0),
  credit("acc-csp", "Chase Sapphire Preferred", "2222", 410.5, 15000),
  credit("acc-odd", "Plaid Credit Card", "3333", 50, 2000),
  { account_id: "acc-chk", name: "Checking", mask: "9999", type: "depository", subtype: "checking", balances: { current: 900, limit: null } },
];
const tx = (id: string, account: string, amount: number, merchant: string, detailed: string, extra: Record<string, unknown> = {}) =>
  ({ transaction_id: id, account_id: account, amount, date: "2026-12-20", pending: false, name: merchant.toUpperCase(), merchant_name: merchant, personal_finance_category: { primary: detailed.split("_").slice(0, 2).join("_").replace(/_(GROCERIES|RESTAURANT)$/, ""), detailed }, ...extra });

const fakeFetch = vi.fn(async (url: string, init: { body: string }) => {
  const path = new URL(url).pathname;
  const body = JSON.parse(init.body);
  calls.push({ path, body });
  const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
  if (failNext && failNext.path === path) { const f = failNext; failNext = null; return json(400, { error_type: f.type ?? "ITEM_ERROR", error_code: f.code, error_message: `fake ${f.code}`, display_message: null }); }
  switch (path) {
    case "/link/token/create": return json(200, { link_token: body.access_token ? "link-update-1" : "link-new-1" });
    case "/item/public_token/exchange": return json(200, { access_token: "access-sandbox-abc", item_id: "item-1" });
    case "/item/get": return json(200, { item: { institution_id: "ins_3" } });
    case "/institutions/get_by_id": return json(200, { institution: { name: "Chase" } });
    case "/accounts/get": return json(200, { accounts: ACCOUNTS });
    case "/liabilities/get": return json(200, { accounts: ACCOUNTS, liabilities: { credit: [{ account_id: "acc-csp", last_statement_balance: 300, minimum_payment_amount: 35, next_payment_due_date: "2027-01-12" }] } });
    case "/transactions/sync": return json(200, syncPages[String(body.cursor ?? "")]);
    case "/item/remove": return json(200, { request_id: "r" });
    default: return json(404, { error_code: "NOT_FOUND" });
  }
});

let owner: { id: string; email: string };

beforeAll(async () => {
  Object.assign(process.env, { PLAID_CLIENT_ID: "test-client", PLAID_SECRET: "test-secret", PLAID_ENV: "sandbox", PLAID_ALLOWED_EMAILS: "owner@plaid.test" });
  vi.stubGlobal("fetch", fakeFetch);
  owner = await signUp({ email: "owner@plaid.test", name: "Owner", password: "correct horse battery" });
});
afterAll(() => {
  vi.unstubAllGlobals();
  for (const k of ["PLAID_CLIENT_ID", "PLAID_SECRET", "PLAID_ENV", "PLAID_ALLOWED_EMAILS"]) delete process.env[k];
});
beforeEach(() => {
  calls.length = 0;
  failNext = null;
  syncPages = {
    "": { added: [tx("t1", "acc-csp", 82.5, "Whole Foods Market", "FOOD_AND_DRINK_GROCERIES"), tx("t2", "acc-csp", 40, "Pending Place", "FOOD_AND_DRINK_RESTAURANT", { pending: true })], modified: [], removed: [], next_cursor: "c1", has_more: true },
    c1: { added: [tx("t3", "acc-amex", 64, "Chipotle", "FOOD_AND_DRINK_RESTAURANT"), tx("t4", "acc-csp", -500, "Payment Thank You", "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT", { personal_finance_category: { primary: "LOAN_PAYMENTS", detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" } })], modified: [], removed: [], next_cursor: "c2", has_more: false },
    c2: { added: [], modified: [tx("t1", "acc-csp", 80, "Whole Foods Market", "FOOD_AND_DRINK_GROCERIES")], removed: [{ transaction_id: "t3" }], next_cursor: "c3", has_more: false },
    c3: { added: [], modified: [], removed: [], next_cursor: "c3", has_more: false },
  };
});

describe("Plaid integration", () => {
  it("is limited to allowed emails and needs keys", async () => {
    const stranger = await signUp({ email: "stranger@plaid.test", name: "S", password: "correct horse battery" });
    await expect(plaidLinkToken(stranger, ["accounts"])).rejects.toThrow(/site owner/);
    await expect(completePlaidLink(stranger, "public-x", ["accounts"])).rejects.toThrow(/site owner/);
    const id = process.env.PLAID_CLIENT_ID;
    delete process.env.PLAID_CLIENT_ID;
    try { await expect(plaidLinkToken(owner, ["accounts"])).rejects.toThrow(/not set up/); } finally { process.env.PLAID_CLIENT_ID = id; }
    expect(calls).toHaveLength(0);
  });

  it("creates a link token for credit cards with the requested products only", async () => {
    expect(await plaidLinkToken(owner, ["accounts", "balances", "transactions"])).toBe("link-new-1");
    const body = calls[0].body;
    expect(body).toMatchObject({ client_id: "test-client", secret: "test-secret", user: { client_user_id: owner.id }, products: ["liabilities", "transactions"], account_filters: { credit: { account_subtypes: ["credit card"] } } });
    await expect(plaidLinkToken(owner, ["balances"])).rejects.toThrow(/Account list access/);
    await plaidLinkToken(owner, ["accounts"]);
    expect(calls.at(-1)!.body.products).toEqual(["liabilities"]);
  });

  it("connects: links existing cards by last 4, matches the catalog, and adds a placeholder for the rest", async () => {
    const manual = await addCatalogCard(owner.id, "amex-gold", { last4: "1005" });
    const r = await completePlaidLink(owner, "public-sandbox-xyz", ["accounts", "balances", "transactions"]);
    expect(r).toMatchObject({ institutionName: "Chase", accountsLinked: 1, accountsAdded: 2, firstSync: { ok: true } });

    const db = await getDb();
    const [conn] = await db.select().from(s.connections).where(eq(s.connections.id, r.connectionId));
    expect(decrypt(conn.accessTokenEnc!)).toBe("access-sandbox-abc");
    expect(conn.accessTokenEnc).not.toContain("access-sandbox");
    expect(conn).toMatchObject({ providerId: "plaid", institutionId: "ins_3", syncCursor: "c2", status: "active" });

    const wallet = await getWallet(owner.id);
    expect(wallet).toHaveLength(3); // checking account ignored
    const amex = wallet.find((w) => w.uc.id === manual.id)!;
    expect(amex.uc).toMatchObject({ connectionId: r.connectionId, externalAccountId: "acc-amex", dataSource: "provider" });
    const csp = wallet.find((w) => w.uc.externalAccountId === "acc-csp")!;
    expect(csp.uc).toMatchObject({ catalogCardId: "chase-sapphire-preferred", last4: "2222", balanceCents: 41050, creditLimitCents: 1500000, statementBalanceCents: 30000, minimumPaymentCents: 3500, dueDate: "2027-01-12" });
    const odd = wallet.find((w) => w.uc.externalAccountId === "acc-odd")!;
    expect(odd.isCustom).toBe(true);
    expect(odd.card.verification).toBe("unverified");

    const txns = await db.select().from(s.transactions).where(eq(s.transactions.userId, owner.id));
    expect(txns.map((t) => t.externalId).sort()).toEqual(["t1", "t3"]); // pending and payment skipped
    expect(txns.find((t) => t.externalId === "t1")).toMatchObject({ amountCents: 8250, category: "groceries", merchantId: "whole_foods", source: "provider" });

    // Second sync continues from the cursor: modified rows update, removed rows go.
    expect(await syncConnection(r.connectionId, "manual")).toMatchObject({ ok: true, stats: { transactionsAdded: 0, transactionsRemoved: 1 } });
    expect(calls.filter((c) => c.path === "/transactions/sync").at(-1)!.body.cursor).toBe("c2");
    const after = await db.select().from(s.transactions).where(eq(s.transactions.userId, owner.id));
    expect(after.map((t) => [t.externalId, t.amountCents])).toEqual([["t1", 8000]]);
    expect((await db.select().from(s.connections).where(eq(s.connections.id, r.connectionId)))[0].syncCursor).toBe("c3");

    // Linking the same bank again replaces the old link: no duplicate cards or connections, old link removed at Plaid.
    const again = await completePlaidLink(owner, "public-again", ["accounts", "balances"]);
    expect(again).toMatchObject({ connectionId: r.connectionId, accountsAdded: 0 });
    expect(calls.some((c) => c.path === "/item/remove")).toBe(true);
    expect(await getWallet(owner.id)).toHaveLength(3);
    expect((await listConnections(owner.id)).filter((c) => c.providerId === "plaid")).toHaveLength(1);

    // The placeholder can be identified as a catalog card without losing its link.
    await identifyCard(owner.id, odd.uc.id, "chase-freedom-unlimited");
    const fixed = (await getWallet(owner.id)).find((w) => w.uc.id === odd.uc.id)!;
    expect(fixed).toMatchObject({ isCustom: false, uc: { catalogCardId: "chase-freedom-unlimited", externalAccountId: "acc-odd" } });
  });

  it("asks for re-login on ITEM_LOGIN_REQUIRED and recovers through Link update mode", async () => {
    const u = await signUp({ email: "owner2@plaid.test", name: "O2", password: "correct horse battery" });
    process.env.PLAID_ALLOWED_EMAILS = "owner@plaid.test,owner2@plaid.test";
    const r = await completePlaidLink(u, "public-1", ["accounts", "balances"]);
    failNext = { path: "/liabilities/get", code: "ITEM_LOGIN_REQUIRED" };
    expect(await syncConnection(r.connectionId, "scheduled")).toMatchObject({ ok: false, retryable: false });
    expect((await listConnections(u.id))[0].status).toBe("reauth_required");
    await expect(syncNow(u.id, r.connectionId)).rejects.toThrow(/Reconnect/);
    expect(await plaidLinkToken(u, [], r.connectionId)).toBe("link-update-1");
    expect(calls.at(-1)!.body.access_token).toBe("access-sandbox-abc");
    expect(await completePlaidUpdate(u, r.connectionId)).toMatchObject({ ok: true });
    expect((await listConnections(u.id))[0].status).toBe("active");
  });

  it("treats rate limits and outages as retryable, and falls back when statement data is not offered", async () => {
    const u = await signUp({ email: "owner3@plaid.test", name: "O3", password: "correct horse battery" });
    process.env.PLAID_ALLOWED_EMAILS = "owner3@plaid.test";
    const r = await completePlaidLink(u, "public-3", ["accounts", "balances"]);
    failNext = { path: "/liabilities/get", code: "RATE_LIMIT", type: "RATE_LIMIT_EXCEEDED" };
    expect(await syncConnection(r.connectionId, "scheduled")).toMatchObject({ ok: false, retryable: true });
    failNext = { path: "/liabilities/get", code: "INSTITUTION_DOWN" };
    expect(await syncConnection(r.connectionId, "scheduled")).toMatchObject({ ok: false, retryable: true });
    failNext = { path: "/liabilities/get", code: "PRODUCTS_NOT_SUPPORTED" };
    expect(await syncConnection(r.connectionId, "scheduled")).toMatchObject({ ok: true });
    const csp = (await getWallet(u.id)).find((w) => w.uc.externalAccountId === "acc-csp")!;
    expect(csp.uc.balanceCents).toBe(41050);
  });

  it("merges a synced duplicate into the card added by hand, keeping its history", async () => {
    const u = await signUp({ email: "owner5@plaid.test", name: "O5", password: "correct horse battery" });
    process.env.PLAID_ALLOWED_EMAILS = "owner5@plaid.test";
    // Added by hand without last 4, so Plaid cannot match it and adds a second copy.
    const manual = await addCatalogCard(u.id, "chase-sapphire-preferred", { openedOn: "2023-05-01" });
    await setBenefitState(u.id, manual.id, "hotel-credit", { enrolled: true });
    await logBenefitUsage(u.id, manual.id, "hotel-credit", { usedOn: "2026-12-01", amountCents: 4000 });
    const r = await completePlaidLink(u, "public-5", ["accounts", "balances", "transactions"]);
    const synced = (await getWallet(u.id)).find((w) => w.uc.externalAccountId === "acc-csp")!;
    expect(synced.uc.id).not.toBe(manual.id);

    const other = await signUp({ email: "other5@plaid.test", name: "X", password: "correct horse battery" });
    await expect(mergeLinkedCard(other.id, synced.uc.id, manual.id)).rejects.toThrow(/not found/i);
    await expect(mergeLinkedCard(u.id, manual.id, synced.uc.id)).rejects.toThrow(/synced from a bank/);
    const amexLinked = (await getWallet(u.id)).find((w) => w.uc.externalAccountId === "acc-amex")!;
    await expect(mergeLinkedCard(u.id, synced.uc.id, amexLinked.uc.id)).rejects.toThrow(/already synced/);

    await mergeLinkedCard(u.id, synced.uc.id, manual.id);
    const wallet = await getWallet(u.id);
    expect(wallet.some((w) => w.uc.id === synced.uc.id)).toBe(false);
    const merged = wallet.find((w) => w.uc.id === manual.id)!;
    expect(merged.uc).toMatchObject({ connectionId: r.connectionId, externalAccountId: "acc-csp", dataSource: "provider", last4: "2222", openedOn: "2023-05-01", balanceCents: 41050, dueDate: "2027-01-12" });
    const db = await getDb();
    expect((await db.select().from(s.transactions).where(eq(s.transactions.userId, u.id))).filter((t) => t.userCardId === manual.id).map((t) => t.externalId)).toEqual(["t1"]);
    expect(await db.select().from(s.benefitUsage).where(eq(s.benefitUsage.userCardId, manual.id))).toHaveLength(1);

    // Later syncs update the merged card, and manual edits stay blocked for synced cards.
    syncPages.c2 = syncPages.c3;
    expect(await syncConnection(r.connectionId, "manual")).toMatchObject({ ok: true });
    expect((await getWallet(u.id)).find((w) => w.uc.id === manual.id)!.uc.lastSyncedAt).toBeInstanceOf(Date);
    await updateCardDetails(u.id, manual.id, { nickname: "My CSP" });
  });

  it("names placeholders automatically on the next sync when a catalog card clearly matches", async () => {
    const u = await signUp({ email: "owner6@plaid.test", name: "O6", password: "correct horse battery" });
    process.env.PLAID_ALLOWED_EMAILS = "owner6@plaid.test";
    const r = await completePlaidLink(u, "public-6", ["accounts", "balances"]);
    const odd = (await getWallet(u.id)).find((w) => w.uc.externalAccountId === "acc-odd")!;
    expect(odd.isCustom).toBe(true);
    // Simulate a placeholder whose name the matcher can now resolve (e.g. after a matching improvement).
    const db = await getDb();
    await db.update(s.userCards).set({ custom: { ...odd.uc.custom!, name: "Freedom Unlimited Visa" } }).where(eq(s.userCards.id, odd.uc.id));
    expect(await syncConnection(r.connectionId, "scheduled")).toMatchObject({ ok: true });
    const after = (await getWallet(u.id)).find((w) => w.uc.id === odd.uc.id)!;
    expect(after).toMatchObject({ isCustom: false, uc: { catalogCardId: "chase-freedom-unlimited", externalAccountId: "acc-odd" } });
    // A card the user created themselves is never touched.
    const { addCustomCard } = await import("@/services/wallet");
    const mine = await addCustomCard(u.id, { name: "Freedom Unlimited", issuerName: "Chase", programId: "cash", annualFeeCents: 0, network: "Visa", baseRate: 1, bonuses: [] });
    await syncConnection(r.connectionId, "scheduled");
    expect((await getWallet(u.id)).find((w) => w.uc.id === mine.id)!.isCustom).toBe(true);
  });

  it("sets the renewal date from an annual fee charge, without overriding one the user entered", async () => {
    const u = await signUp({ email: "owner7@plaid.test", name: "O7", password: "correct horse battery" });
    process.env.PLAID_ALLOWED_EMAILS = "owner7@plaid.test";
    syncPages[""] = { added: [tx("f1", "acc-csp", 95, "ANNUAL MEMBERSHIP FEE", "BANK_FEES_OTHER_BANK_FEES", { personal_finance_category: { primary: "BANK_FEES", detailed: "BANK_FEES_OTHER_BANK_FEES" } }), tx("f2", "acc-amex", 325, "ANNUAL FEE", "BANK_FEES_OTHER_BANK_FEES", { personal_finance_category: { primary: "BANK_FEES", detailed: "BANK_FEES_OTHER_BANK_FEES" } })], modified: [], removed: [], next_cursor: "c2", has_more: false };
    const manual = await addCatalogCard(u.id, "amex-gold", { last4: "1005" });
    await updateCardDetails(u.id, manual.id, { feeRenewsOn: "2027-06-01" });
    await completePlaidLink(u, "public-7", ["accounts", "balances", "transactions"]);
    const w = await getWallet(u.id);
    expect(w.find((x) => x.uc.externalAccountId === "acc-csp")!.uc).toMatchObject({ feeRenewsOn: "2026-12-20", feeRenewsSource: "bank" });
    expect(w.find((x) => x.uc.id === manual.id)!.uc).toMatchObject({ feeRenewsOn: "2027-06-01", feeRenewsSource: "manual" });
    const db = await getDb();
    expect((await db.select().from(s.transactions).where(eq(s.transactions.userId, u.id))).some((t) => t.externalId === "f1")).toBe(false); // fees are not purchases
  });

  it("revokes at Plaid and destroys the token", async () => {
    const u = await signUp({ email: "owner4@plaid.test", name: "O4", password: "correct horse battery" });
    process.env.PLAID_ALLOWED_EMAILS = "owner4@plaid.test";
    const r = await completePlaidLink(u, "public-4", ["accounts", "balances", "transactions"]);
    await revokeConnection(u.id, r.connectionId, true);
    expect(calls.at(-1)).toMatchObject({ path: "/item/remove", body: { access_token: "access-sandbox-abc" } });
    const db = await getDb();
    const [conn] = await db.select().from(s.connections).where(eq(s.connections.id, r.connectionId));
    expect(conn).toMatchObject({ status: "revoked", accessTokenEnc: null });
    expect(await db.select().from(s.transactions).where(eq(s.transactions.userId, u.id))).toHaveLength(0);
  });
});

describe("catalog matching", () => {
  it("matches bank account names to catalog cards, preferring the bank's own cards", async () => {
    const catalog = await loadCards();
    expect(matchCatalogCard("Sapphire Preferred", "Chase", catalog)).toBe("chase-sapphire-preferred");
    expect(matchCatalogCard("Blue Cash Preferred®", "American Express", catalog)).toBe("amex-blue-cash-preferred");
    expect(matchCatalogCard("CREDIT CARD", "Chase", catalog)).toBeNull();
    expect(matchCatalogCard("Double Cash Card", "Citibank Online", catalog)).toBe("citi-double-cash");
    expect(matchCatalogCard("Freedom", "Chase", catalog)).toBeNull(); // Unlimited vs Flex: ambiguous
    // Account names in the formats banks report.
    expect(matchCatalogCard("Atmos Rewards Ascent Visa Signature", "Bank of America", catalog)).toBe("boa-atmos-ascent");
    expect(matchCatalogCard("World of Hyatt Credit Card", "Chase", catalog)).toBe("chase-world-of-hyatt");
    expect(matchCatalogCard("Citi®/AAdvantage® Platinum Select® World Elite Mastercard®", "Citibank Online", catalog)).toBe("citi-aadvantage-platinum-select");
    expect(matchCatalogCard("Ultimate Rewards®", "Chase", catalog)).toBeNull();
    const ur = narrowByProgram("Ultimate Rewards®", issuerCards("Chase", catalog)).map((c) => c.id).sort();
    expect(ur).toEqual(["chase-freedom-flex", "chase-freedom-unlimited", "chase-sapphire-preferred", "chase-sapphire-reserve"]);
    const chase = issuerCards("Chase", catalog);
    expect(narrowByProgram("CREDIT CARD", chase).length).toBe(chase.filter((c) => c.variant === "personal").length);
    expect(narrowByProgram("Ink Business card", chase).every((c) => chase.includes(c))).toBe(true);
  });
});
