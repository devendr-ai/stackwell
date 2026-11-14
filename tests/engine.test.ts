import { describe, expect, it } from "vitest";
import { evaluateCard, projectAnnual, recommend, type EngineCard, type EngineOffer, type Preference, type Purchase } from "@/domain/engine";
import type { EarningRule, Program } from "@/domain/types";

const prov = { sourceId: "test", verification: "verified" as const };
const rule = (key: string, kind: EarningRule["kind"], multiplier: number, categories: string[], o: Partial<EarningRule> = {}): EarningRule => ({ ...prov, key, kind, multiplier, categories, merchants: [], choiceOptions: [], selectCount: 1, channel: "any", requiresActivation: false, exclusions: [], ...o });
const CASH: Program = { id: "cash", name: "Cash back", kind: "cash", unitLabel: "cash back", defaultCpp: 1 };
const PTS: Program = { id: "pts", name: "Flex Points", kind: "transferable", unitLabel: "points", defaultCpp: 1.5 };
const card = (id: string, program: Program, rules: EarningRule[], o: Partial<EngineCard> = {}): EngineCard => ({ id, name: id, issuerName: "Test", program, cpp: program.defaultCpp, active: true, rules, selections: {}, activations: {}, capSpentCents: {}, ...o });
const MAX: Preference = { mode: "max_value", boostPct: 10 };
const buy = (o: Partial<Purchase> = {}): Purchase => ({ amountCents: 10000, category: "dining", date: "2026-11-14", ...o });

const flat2 = card("flat2", CASH, [rule("base", "base", 2, [])]);
const dining3 = card("dining3", PTS, [rule("base", "base", 1, []), rule("dining", "category", 3, ["dining"])]);

describe("earning rules", () => {
  it("values points with the cents-per-point valuation and cash at face value", () => {
    const r = recommend([flat2, dining3], buy(), [], MAX);
    expect(r.best?.cardId).toBe("dining3");
    expect(r.best?.points).toBe(300);
    expect(r.best?.rewardValueCents).toBeCloseTo(450); // 300 pts × 1.5¢
    expect(r.ranked[1].rewardValueCents).toBeCloseTo(200); // 2% of $100
  });

  it("changes the winner when the user lowers a point valuation", () => {
    const r = recommend([flat2, { ...dining3, cpp: 0.5 }], buy(), [], MAX);
    expect(r.best?.cardId).toBe("flat2");
  });

  it("lets a broad category cover a narrower purchase but not the reverse", () => {
    const travel = card("travel", CASH, [rule("base", "base", 1, []), rule("t", "category", 3, ["travel"])]);
    const hotels = card("hotels", CASH, [rule("base", "base", 1, []), rule("h", "category", 4, ["hotels"])]);
    expect(evaluateCard(travel, buy({ category: "flights" }), [], MAX).rewardValueCents).toBeCloseTo(300);
    expect(evaluateCard(hotels, buy({ category: "travel" }), [], MAX).rewardValueCents).toBeCloseTo(100);
  });

  it("applies merchant-specific rules regardless of category", () => {
    const store = card("store", CASH, [rule("base", "base", 1, []), rule("amz", "category", 5, [], { merchants: ["amazon"] })]);
    expect(evaluateCard(store, buy({ category: "online_shopping", merchantId: "amazon" }), [], MAX).rewardValueCents).toBeCloseTo(500);
    expect(evaluateCard(store, buy({ category: "online_shopping", merchantId: "best_buy" }), [], MAX).rewardValueCents).toBeCloseTo(100);
  });

  it("honors merchant exclusions on a category rule", () => {
    const groc = card("groc", CASH, [rule("base", "base", 1, []), rule("g", "category", 6, ["groceries"], { exclusions: ["walmart"] })]);
    const e = evaluateCard(groc, buy({ category: "groceries", merchantId: "walmart" }), [], MAX);
    expect(e.rewardValueCents).toBeCloseTo(100);
  });

  it("counts portal-only rates only for portal bookings and says so otherwise", () => {
    const portal = card("portal", PTS, [rule("base", "base", 1, []), rule("p", "category", 5, ["travel"], { channel: "issuer_portal" })]);
    const direct = evaluateCard(portal, buy({ category: "hotels" }), [], MAX);
    expect(direct.points).toBe(100);
    expect(direct.exclusions.join(" ")).toMatch(/portal/);
    expect(evaluateCard(portal, buy({ category: "hotels", viaPortal: true }), [], MAX).points).toBe(500);
  });
});

describe("caps", () => {
  const capped = (spent: number) => card("capped", CASH, [rule("base", "base", 1, []), rule("g", "category", 6, ["groceries"], { capAmountCents: 600000, capPeriod: "year" })], { capSpentCents: { g: spent } });

  it("splits a purchase that crosses the cap between bonus and base rates", () => {
    const e = evaluateCard(capped(595000), buy({ category: "groceries", amountCents: 10000 }), [], MAX);
    // $50 at 6% + $50 at 1%
    expect(e.rewardValueCents).toBeCloseTo(350);
    expect(e.segments).toHaveLength(2);
  });

  it("earns only the base rate once the cap is used up", () => {
    expect(evaluateCard(capped(600000), buy({ category: "groceries" }), [], MAX).rewardValueCents).toBeCloseTo(100);
  });

  it("shares one cap across rules in the same cap group", () => {
    const c = card("grouped", CASH, [rule("base", "base", 1, []), rule("a", "category", 3, ["gas"], { capAmountCents: 250000, capPeriod: "quarter", capGroup: "combined" }), rule("b", "category", 2, ["groceries"], { capAmountCents: 250000, capPeriod: "quarter", capGroup: "combined" })], { capSpentCents: { combined: 250000 } });
    expect(evaluateCard(c, buy({ category: "groceries" }), [], MAX).rewardValueCents).toBeCloseTo(100);
  });
});

describe("rotating and choice categories", () => {
  const rot = (o: Partial<EngineCard> = {}, r: Partial<EarningRule> = {}) => card("rot", CASH, [rule("base", "base", 1, []), rule("rotating", "rotating", 5, [], { requiresActivation: true, ...r })], o);

  it("never counts a rotating bonus when the quarter's categories are unknown", () => {
    const e = evaluateCard(rot(), buy(), [], MAX);
    expect(e.rewardValueCents).toBeCloseTo(100);
    expect(e.unresolved[0]).toMatch(/not on file/);
  });

  it("counts user-entered rotating categories only for the quarter they confirmed", () => {
    const confirmed = rot({ selections: { rotating: ["dining"] }, activations: { rotating: "2026-Q4" } });
    expect(evaluateCard(confirmed, buy(), [], MAX).rewardValueCents).toBeCloseTo(500);
    expect(evaluateCard(confirmed, buy({ date: "2027-01-05" }), [], MAX).rewardValueCents).toBeCloseTo(100);
  });

  it("requires activation even when the catalog knows the current cycle", () => {
    const known = { categories: ["dining"], cycle: "2026-Q4" };
    expect(evaluateCard(rot({}, known), buy(), [], MAX).rewardValueCents).toBeCloseTo(100);
    expect(evaluateCard(rot({ activations: { rotating: "2026-Q4" } }, known), buy(), [], MAX).rewardValueCents).toBeCloseTo(500);
  });

  it("treats a lapsed catalog cycle as unresolved, not as still earning", () => {
    const lapsed = rot({ activations: { rotating: "2026-Q3" } }, { categories: ["dining"], cycle: "2026-Q3" });
    expect(evaluateCard(lapsed, buy(), [], MAX).rewardValueCents).toBeCloseTo(100);
  });

  it("applies a choice rule only to the selected option, never the whole menu", () => {
    const choice = (sel: string[]) => card("choice", CASH, [rule("base", "base", 1, []), rule("c", "choice", 3, [], { choiceOptions: ["gas", "dining", "travel"] })], { selections: sel.length ? { c: sel } : {} });
    expect(evaluateCard(choice([]), buy(), [], MAX).rewardValueCents).toBeCloseTo(100);
    expect(evaluateCard(choice(["gas"]), buy(), [], MAX).rewardValueCents).toBeCloseTo(100);
    expect(evaluateCard(choice(["dining"]), buy(), [], MAX).rewardValueCents).toBeCloseTo(300);
    expect(evaluateCard(choice(["dining", "gas"]), buy({ category: "gas" }), [], MAX).rewardValueCents).toBeCloseTo(100); // selectCount = 1
  });
});

describe("data quality", () => {
  it("excludes expired, flagged, and out-of-date-range rules", () => {
    const mk = (o: Partial<EarningRule>) => card("x", CASH, [rule("base", "base", 1, []), rule("d", "category", 5, ["dining"], o)]);
    for (const o of [{ verification: "expired" as const }, { verification: "flagged" as const }, { effectiveTo: "2026-10-31" }, { effectiveFrom: "2027-01-01" }]) {
      const e = evaluateCard(mk(o), buy(), [], MAX);
      expect(e.rewardValueCents).toBeCloseTo(100);
      expect(e.exclusions.length).toBeGreaterThan(0);
    }
  });

  it("discloses unverified and stale data as assumptions", () => {
    const c = card("x", CASH, [rule("base", "base", 1, []), rule("d", "category", 5, ["dining"], { verification: "unverified", lastReviewed: "2025-01-01" })]);
    const a = evaluateCard(c, buy(), [], MAX).assumptions.join(" ");
    expect(a).toMatch(/unverified/);
    expect(a).toMatch(/last reviewed 2025-01-01/);
  });
});

describe("offers", () => {
  const offer = (o: Partial<EngineOffer>): EngineOffer => ({ id: "o1", cardId: "flat2", merchantId: "starbucks", merchantName: "Starbucks", rewardKind: "percent", rewardValue: 10, status: "activated", ...o });
  const sbux = buy({ merchantId: "starbucks", amountCents: 5000 });

  it("adds an activated offer on top of card rewards", () => {
    const e = evaluateCard(flat2, sbux, [offer({})], MAX);
    expect(e.rewardValueCents).toBeCloseTo(100);
    expect(e.offerValueCents).toBeCloseTo(500);
    expect(e.totalValueCents).toBeCloseTo(600);
  });

  it("does not count an offer that is not activated, but surfaces it", () => {
    const e = evaluateCard(flat2, sbux, [offer({ status: "available" })], MAX);
    expect(e.offerValueCents).toBe(0);
    expect(e.pendingOffers).toHaveLength(1);
  });

  it("counts only the best of several matching offers (no stacking)", () => {
    const e = evaluateCard(flat2, sbux, [offer({ id: "a", rewardValue: 10 }), offer({ id: "b", rewardKind: "fixed_cash", rewardValue: 8 })], MAX);
    expect(e.offer?.id).toBe("b");
    expect(e.offerValueCents).toBeCloseTo(800);
  });

  it("never applies an offer to a different card", () => {
    const r = recommend([flat2, dining3], sbux, [offer({ cardId: "flat2" })], MAX);
    expect(r.ranked.find((x) => x.cardId === "dining3")?.offerValueCents).toBe(0);
    expect(r.ranked.reduce((s, x) => s + x.offerValueCents, 0)).toBeCloseTo(500);
  });

  it("respects minimum spend, maximum reward, expiry, and used state", () => {
    expect(evaluateCard(flat2, sbux, [offer({ minSpendCents: 6000 })], MAX).offerValueCents).toBe(0);
    expect(evaluateCard(flat2, sbux, [offer({ maxRewardCents: 200 })], MAX).offerValueCents).toBeCloseTo(200);
    expect(evaluateCard(flat2, sbux, [offer({ expiresOn: "2026-11-13" })], MAX).offerValueCents).toBe(0);
    expect(evaluateCard(flat2, sbux, [offer({ status: "used" })], MAX).offerValueCents).toBe(0);
  });

  it("an offer can change which card is best", () => {
    const r = recommend([flat2, dining3], sbux, [offer({ cardId: "flat2" })], MAX);
    expect(r.best?.cardId).toBe("flat2");
    expect(r.summary).toMatch(/activated Starbucks offer/);
  });
});

describe("preferences", () => {
  it("boosts the preferred reward type for ranking without changing reported value", () => {
    const pts = card("pts", PTS, [rule("base", "base", 1.4, [])]); // 1.4 × 1.5¢ = 2.1%
    const max = recommend([flat2, pts], buy(), [], MAX);
    expect(max.best?.cardId).toBe("pts");
    const cash = recommend([flat2, pts], buy(), [], { mode: "cash", boostPct: 10 });
    expect(cash.best?.cardId).toBe("flat2");
    expect(cash.best?.totalValueCents).toBeCloseTo(200);
    expect(cash.summary).toMatch(/reward preference/);
  });

  it("ignores inactive cards", () => {
    expect(recommend([{ ...dining3, active: false }, flat2], buy(), [], MAX).best?.cardId).toBe("flat2");
    expect(recommend([], buy(), [], MAX).best).toBeNull();
  });
});

describe("annual projection", () => {
  it("applies annual caps and leaves unresolved slots at the base rate", () => {
    const c = card("p", CASH, [rule("base", "base", 1, []), rule("g", "category", 6, ["groceries"], { capAmountCents: 600000, capPeriod: "year" }), rule("r", "rotating", 5, [])]);
    const p = projectAnnual(c, { groceries: 1000, dining: 200 }, "2026-11-14");
    // groceries: $12,000/yr → $6,000 at 6% + $6,000 at 1% = $420; dining $2,400 at 1% = $24
    expect(p.rewardsValueCents).toBeCloseTo(44400);
    expect(p.notes.join(" ")).toMatch(/Rotating/);
  });
});
