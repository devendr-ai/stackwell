import "./setup-db";
import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { signUp } from "@/services/accounts";
import { addCatalogCard } from "@/services/wallet";
import { createExtensionToken, listExtensionTokens, NeedsCardChoice, revokeExtensionToken, syncBrowserOffers, userForExtensionToken } from "@/services/browser-offers";

let user: { id: string };
let gold: string, plat: string;
const tiles = [
  { merchant: "New Starbucks", text: "Starbucks Spend $10 or more, earn $2 back. Expires 01/31/2027", added: true },
  { merchant: "Lowe's", text: "Lowe's Earn 10% back, up to a total of $30. 12 days left", added: false },
  { merchant: "Mystery", text: "Shop now", added: false },
];

beforeAll(async () => {
  user = await signUp({ email: "offers@ext.test", name: "Ext", password: "correct horse battery" });
  gold = (await addCatalogCard(user.id, "amex-gold", { last4: "1005" })).id;
  plat = (await addCatalogCard(user.id, "amex-platinum", { last4: "2008" })).id;
  await addCatalogCard(user.id, "chase-sapphire-preferred", { last4: "3333" });
});

describe("extension tokens", () => {
  it("stores only a hash, resolves to the user, and can be revoked", async () => {
    const token = await createExtensionToken(user.id, "Chrome");
    expect(token.startsWith("swx_")).toBe(true);
    const db = await getDb();
    const rows = await db.select().from(s.extensionTokens).where(eq(s.extensionTokens.userId, user.id));
    expect(rows[0].tokenHash).not.toContain(token);
    expect(await userForExtensionToken(token)).toBe(user.id);
    expect(await userForExtensionToken("swx_wrong")).toBeNull();
    expect(await userForExtensionToken(null)).toBeNull();
    const [t] = await listExtensionTokens(user.id);
    expect(t.lastUsedAt).not.toBeNull();
    await revokeExtensionToken(user.id, t.id);
    expect(await userForExtensionToken(token)).toBeNull();
  });
});

describe("offer sync", () => {
  it("asks which card when the issuer has several and no ending is given", async () => {
    await expect(syncBrowserOffers(user.id, { issuer: "amex", tiles })).rejects.toBeInstanceOf(NeedsCardChoice);
  });

  it("matches the card by its ending, parses offers, and skips tiles it cannot read", async () => {
    const r = await syncBrowserOffers(user.id, { issuer: "amex", last4: "1005", tiles }, "2026-12-29");
    expect(r).toMatchObject({ card: { id: gold }, added: 2, skipped: 1 });
    const db = await getDb();
    const offers = await db.select().from(s.offers).where(eq(s.offers.userCardId, gold));
    const sb = offers.find((o) => o.merchant === "Starbucks")!;
    expect(sb).toMatchObject({ status: "activated", source: "browser", rewardKind: "fixed_cash", rewardValue: 2, minSpendCents: 1000, expiresOn: "2027-01-31" });
    expect(offers.find((o) => o.merchant === "Lowe's")).toMatchObject({ status: "available", rewardKind: "percent", maxRewardCents: 3000, expiresOn: "2027-01-10" });
    const [card] = await db.select().from(s.userCards).where(eq(s.userCards.id, gold));
    expect(card.offersSyncedAt).not.toBeNull();
  });

  it("updates on resync without duplicating, follows the bank on added status, and keeps used offers used", async () => {
    const db = await getDb();
    await db.update(s.offers).set({ status: "used" }).where(and(eq(s.offers.userCardId, gold), eq(s.offers.merchant, "Starbucks")));
    const r = await syncBrowserOffers(user.id, { issuer: "amex", last4: "1005", tiles: [{ ...tiles[0], added: false }, { ...tiles[1], added: true }] });
    expect(r).toMatchObject({ added: 0, updated: 2 });
    const offers = await db.select().from(s.offers).where(eq(s.offers.userCardId, gold));
    expect(offers).toHaveLength(2);
    expect(offers.find((o) => o.merchant === "Starbucks")!.status).toBe("used");
    expect(offers.find((o) => o.merchant === "Lowe's")!.status).toBe("activated");
  });

  it("removes offers no longer seen for three weeks unless added", async () => {
    const db = await getDb();
    await syncBrowserOffers(user.id, { issuer: "amex", userCardId: plat, tiles: [{ merchant: "Hilton", text: "Hilton Spend $250, earn $50 back", added: false }] });
    await db.update(s.offers).set({ lastSeenAt: new Date(Date.now() - 30 * 86400000) }).where(eq(s.offers.userCardId, plat));
    const r = await syncBrowserOffers(user.id, { issuer: "amex", userCardId: plat, tiles: [] });
    expect(r.removed).toBe(1);
  });

  it("rejects unsupported issuers, full card numbers, and cards from another issuer", async () => {
    await expect(syncBrowserOffers(user.id, { issuer: "discover", tiles: [] })).rejects.toThrow(/not supported/);
    const r = await syncBrowserOffers(user.id, { issuer: "chase", tiles: [{ merchant: "Shop", text: "Card 4111 1111 1111 1111 earn $5 back", added: false }] });
    expect(r.added).toBe(0);
    await expect(syncBrowserOffers(user.id, { issuer: "citi", tiles: [] })).rejects.toThrow(/No active Citi card/);
  });
});

describe("weekly refresh reminder", () => {
  it("reminds extension users once a week when a card's offers are stale", async () => {
    const { scanReminders, listNotifications } = await import("@/notifications/service");
    await createExtensionToken(user.id, "Chrome");
    await scanReminders(user.id, "2027-01-20"); // a Wednesday, weeks after the last sync
    await scanReminders(user.id, "2027-01-22"); // same week: no repeat
    const n = (await listNotifications(user.id)).filter((x) => x.dedupeKey.startsWith("offer-refresh:"));
    expect(n).toHaveLength(1);
    expect(n[0].title).toMatch(/Refresh your card offers/);
    await scanReminders(user.id, "2027-01-27"); // next week
    expect((await listNotifications(user.id)).filter((x) => x.dedupeKey.startsWith("offer-refresh:"))).toHaveLength(2);
  });
});
