import { afterEach, describe, expect, it } from "vitest";
import { BUILTIN_CARDS, builtinAdapter } from "@/catalog/builtin";
import { fuermosiAdapter, mapCategories, normalizeFuermosiCard, type UpBonus, type UpCard } from "@/catalog/fuermosi";
import { CatalogSourceDisabledError } from "@/catalog/adapter";
import { isKnownCategory } from "@/domain/categories";
import { merchantById } from "@/domain/merchants";
import { programById } from "@/catalog/programs";

// Fixture written for this test in the upstream schema's shape. It is not copied from the repository.
const up: UpCard = {
  id: "example-bank-rewards", issuerId: "example-bank", name: "Example Rewards® Card", network: "Visa", variant: "personal", annualFee: { amount: 95, waivedFirstYear: true }, status: "active", foreignTransactionFee: false,
  sourceMeta: { lastReviewedDate: "2026-09-01", sourceUrls: ["https://example.com/card"] },
  earningRates: [
    { multiplier: 1, rewardUnit: "points", eligibleCategories: ["everything_else"] },
    { multiplier: 3, rewardUnit: "points", eligibleCategories: ["dining", "gas_stations"], spendCap: { amount: 6000, period: { unit: "year", count: 1, anchor: "calendar" } } },
    { multiplier: 5, rewardUnit: "points", eligibleCategories: ["chase_travel"] },
    { multiplier: 2, rewardUnit: "points", eligibleCategories: ["some_unknown_thing"] },
  ],
  benefits: [
    { id: "credit", name: "Travel credit", benefitType: "statement_credit", category: "travel", renewalPeriod: { unit: "year", count: 1, anchor: "card_anniversary" }, statementCreditDetail: { amount: 100 }, terms: "Enrollment required.", lastVerified: "2026-08-15" },
    { id: "rotating", name: "5% rotating", benefitType: "bonus_category", category: "shopping", bonusCategoryDetail: { multiplier: 5, rewardUnit: "points", categorySelection: { mode: "issuer_rotating", options: ["grocery_stores"], currentCycle: "2026-Q3" } } },
    { id: "choice", name: "3% choice", benefitType: "bonus_category", category: "shopping", bonusCategoryDetail: { multiplier: 3, rewardUnit: "points", categorySelection: { mode: "user_choice", options: ["gas_stations", "dining", "travel"] } } },
  ],
};
const bonus: UpBonus = { cardId: up.id, currentOffers: [{ rewardAmount: 60000, rewardUnit: "points", spendRequirement: 4000, timeframeDays: 90 }], sourceMeta: { lastReviewedDate: "2026-09-01" } };

describe("fuermosi adapter mapping", () => {
  const { card, warnings } = normalizeFuermosiCard(up, bonus, "Example Bank");

  it("normalizes identity, strips trademark symbols, and never carries an image", () => {
    expect(card).toMatchObject({ id: "example-bank-rewards", name: "Example Rewards Card", issuerName: "Example Bank", annualFeeCents: 9500, feeWaivedFirstYear: true });
    expect(JSON.stringify(card)).not.toMatch(/imageUrl|\.png|cloudfront/);
  });

  it("marks everything as community-sourced, never verified", () => {
    expect(card.verification).toBe("community");
    expect(card.rules.every((r) => r.verification !== "verified")).toBe(true);
    expect(card.lastReviewed).toBe("2026-09-01");
  });

  it("maps categories, caps, and portal-only rates", () => {
    expect(card.rules.find((r) => r.kind === "base")?.multiplier).toBe(1);
    expect(card.rules.find((r) => r.multiplier === 3 && r.kind === "category")).toMatchObject({ categories: ["dining", "gas"], capAmountCents: 600000, capPeriod: "year" });
    expect(card.rules.find((r) => r.multiplier === 5 && r.kind === "category")).toMatchObject({ channel: "issuer_portal", categories: ["travel"] });
  });

  it("flags rules it cannot map instead of guessing", () => {
    expect(card.rules.find((r) => r.multiplier === 2)?.verification).toBe("flagged");
    expect(warnings.join(" ")).toMatch(/some_unknown_thing/);
  });

  it("keeps choice menus as menus and rotating cycles as cycles", () => {
    expect(card.rules.find((r) => r.kind === "choice")).toMatchObject({ categories: [], choiceOptions: ["gas", "dining", "travel"] });
    expect(card.rules.find((r) => r.kind === "rotating")).toMatchObject({ categories: ["groceries"], cycle: "2026-Q3", requiresActivation: true });
  });

  it("maps credits with their renewal period and enrollment requirement", () => {
    expect(card.benefits[0]).toMatchObject({ amountCents: 10000, periodUnit: "year", anchor: "anniversary", requiresEnrollment: true, lastReviewed: "2026-08-15" });
  });

  it("maps the welcome offer", () => {
    expect(card.welcomeOffers[0]).toMatchObject({ bonusAmount: 60000, bonusUnit: "points", spendRequiredCents: 400000, windowMonths: 3 });
  });

  it("resolves portal slugs to a category", () => {
    expect(mapCategories(["capital_one_travel_hotels"])).toMatchObject({ portal: true, categories: ["hotels"] });
  });
});

describe("license gate", () => {
  afterEach(() => { delete process.env.CATALOG_FUERMOSI_ENABLED; delete process.env.CATALOG_FUERMOSI_PERMISSION_REF; });

  it("is disabled by default and refuses to fetch", async () => {
    expect(fuermosiAdapter.info.licenseStatus).toBe("unlicensed");
    expect(fuermosiAdapter.availability().enabled).toBe(false);
    await expect(fuermosiAdapter.fetch()).rejects.toBeInstanceOf(CatalogSourceDisabledError);
  });

  it("stays disabled without a recorded permission reference", () => {
    process.env.CATALOG_FUERMOSI_ENABLED = "true";
    expect(fuermosiAdapter.availability().enabled).toBe(false);
    process.env.CATALOG_FUERMOSI_PERMISSION_REF = "email from owner 2026-11-20";
    expect(fuermosiAdapter.availability().enabled).toBe(true);
  });
});

describe("built-in sample catalog integrity", () => {
  it("marks a card verified only with a source URL and review date, and keeps unconfirmed items unverified", () => {
    expect(builtinAdapter.info.licenseStatus).toBe("owned");
    for (const c of BUILTIN_CARDS) {
      for (const item of [c, ...c.rules, ...c.benefits, ...c.welcomeOffers]) {
        expect(["verified", "unverified"], c.id).toContain(item.verification);
        if (item.verification === "verified") {
          expect(item.sourceUrl, c.id).toMatch(/^https:\/\//);
          expect(item.lastReviewed, c.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        }
      }
    }
    const byId = new Map(BUILTIN_CARDS.map((c) => [c.id, c]));
    // Terms the issuer page did not state stay unverified even on a reviewed card.
    expect(byId.get("capital-one-venture-x")!.verification).toBe("verified");
    expect(byId.get("capital-one-venture-x")!.benefits.find((b) => b.key === "travel-credit")!.verification).toBe("unverified");
    expect(byId.get("amex-platinum")!.rules.find((r) => r.kind === "base")!.verification).toBe("unverified");
    // A discontinued card whose terms are no longer published is recorded as reviewed but not vouched for.
    expect(byId.get("citi-custom-cash")).toMatchObject({ status: "discontinued", verification: "unverified", lastReviewed: "2026-11-15" });
    expect(BUILTIN_CARDS.filter((c) => c.verification === "verified").length).toBeGreaterThanOrEqual(60);
    expect(BUILTIN_CARDS.length).toBeGreaterThanOrEqual(140);
  });

  it("has unique ids, a base rate, and only known categories, merchants, and programs", () => {
    expect(new Set(BUILTIN_CARDS.map((c) => c.id)).size).toBe(BUILTIN_CARDS.length);
    for (const c of BUILTIN_CARDS) {
      expect(programById(c.programId), c.id).toBeTruthy();
      if (c.verification === "verified") expect(c.rules.some((r) => r.kind === "base"), c.id).toBe(true); // partial listings may lack one
      expect(new Set(c.rules.map((r) => r.key)).size, c.id).toBe(c.rules.length);
      expect(new Set(c.benefits.map((b) => b.key)).size, c.id).toBe(c.benefits.length);
      for (const r of c.rules) {
        for (const cat of [...r.categories, ...r.choiceOptions]) expect(isKnownCategory(cat), `${c.id}:${cat}`).toBe(true);
        for (const m of r.merchants) expect(merchantById(m), `${c.id}:${m}`).toBeTruthy();
      }
    }
  });
});
