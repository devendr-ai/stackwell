import "./setup-db";
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { signUp } from "@/services/accounts";
import { createOffer } from "@/services/offers";
import { offerTracking, reconcileOffers } from "@/services/offer-track";
import { addCatalogCard, addManualTransaction } from "@/services/wallet";

let user: { id: string };
let card: string;
beforeAll(async () => {
  user = await signUp({ email: "track@offers.test", name: "Track", password: "correct horse battery" });
  card = (await addCatalogCard(user.id, "amex-gold")).id;
});

describe("offer tracking", () => {
  it("shows progress, marks the offer used when its credit posts, and totals savings", async () => {
    const o = await createOffer(user.id, { userCardId: card, merchant: "Lowe's", rewardKind: "fixed_cash", rewardValue: 30, maxRewardCents: null, minSpendCents: 15000, expiresOn: "2099-01-31", terms: null, activated: true, reminderDays: null });
    const today = new Date().toISOString().slice(0, 10);
    await addManualTransaction(user.id, card, { postedOn: today, merchant: "LOWE'S #1234", category: "home_improvement", amountCents: 9000 });
    let t = await offerTracking(user.id);
    expect(t.progress.get(o.id)).toMatchObject({ spentCents: 9000, qualified: false });
    expect(t.summary).toMatchObject({ openOffers: 1, addedOffers: 1, offerValueCents: 3000 });

    await addManualTransaction(user.id, card, { postedOn: today, merchant: "Lowes.com", category: "home_improvement", amountCents: 7000 });
    expect((await offerTracking(user.id)).progress.get(o.id)).toMatchObject({ qualified: true, earnedCents: 3000 });

    const db = await getDb();
    await db.insert(s.transactions).values({ userId: user.id, userCardId: card, postedOn: today, merchant: "AMEX OFFER CREDIT LOWE'S", category: "other", amountCents: -3000, source: "provider", externalId: "credit-1" });
    expect(await reconcileOffers(user.id)).toEqual({ matched: 1 });
    expect(await reconcileOffers(user.id)).toEqual({ matched: 0 });
    const [row] = await db.select().from(s.offers).where(eq(s.offers.id, o.id));
    expect(row).toMatchObject({ status: "used", savedCents: 3000 });
    t = await offerTracking(user.id);
    expect(t.summary.savedYearCents).toBe(3000);
    expect(t.savings[0]).toMatchObject({ merchant: "Lowe's", amountCents: 3000, matched: true });
  });
});
