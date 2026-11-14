/**
 * Stackwell's own starter catalog. Authored for this project from general knowledge of
 * publicly advertised card terms. It has NOT been checked against current issuer terms,
 * so every record ships as `unverified` with no review date, and the UI labels it as sample data.
 * Card and issuer names identify the products only; no logos, card art, or third-party text are included.
 */
import type { Benefit, EarningRule, NormalizedCard } from "@/domain/types";
import type { CatalogAdapter, CatalogFetchResult } from "./adapter";
import { PROGRAMS } from "./programs";

export const BUILTIN_SOURCE_ID = "stackwell-sample";
const prov = { sourceId: BUILTIN_SOURCE_ID, sourceUrl: null, lastReviewed: null, verification: "unverified" as const, effectiveFrom: null, effectiveTo: null };

type RuleOpts = Partial<Pick<EarningRule, "merchants" | "channel" | "capAmountCents" | "capPeriod" | "capGroup" | "terms" | "exclusions" | "requiresActivation" | "choiceOptions" | "selectCount">>;
const rule = (key: string, kind: EarningRule["kind"], multiplier: number, categories: string[], o: RuleOpts = {}): EarningRule => ({
  ...prov, key, kind, multiplier, categories, merchants: [], choiceOptions: [], selectCount: 1, channel: "any", requiresActivation: false, exclusions: [], cycle: null, ...o,
});
const base = (x: number) => rule("base", "base", x, []);
const cat = (key: string, x: number, categories: string[], o: RuleOpts = {}) => rule(key, "category", x, categories, o);
const portal = (x: number, categories: string[] = ["travel"]) => rule("portal", "category", x, categories, { channel: "issuer_portal", terms: "Only for bookings made through the issuer's travel portal." });

type BenOpts = Partial<Pick<Benefit, "description" | "requiresEnrollment" | "eligibility" | "terms" | "periodCount" | "category" | "type">>;
const credit = (key: string, name: string, dollars: number, periodUnit: Benefit["periodUnit"], anchor: Benefit["anchor"], o: BenOpts = {}): Benefit => ({
  ...prov, key, name, type: "statement_credit", category: "other", amountCents: dollars * 100, periodUnit, periodCount: 1, anchor, isOneTime: false, requiresEnrollment: false, ...o,
});
const perk = (key: string, name: string, type: string, description: string): Benefit => ({
  ...prov, key, name, description, type, category: "travel", amountCents: null, periodUnit: null, periodCount: 1, anchor: null, isOneTime: false, requiresEnrollment: false,
});

const ISSUERS: Record<string, string> = {
  chase: "Chase", amex: "American Express", capital_one: "Capital One", citi: "Citi", wells_fargo: "Wells Fargo", discover: "Discover", bank_of_america: "Bank of America",
};

type CardOpts = { fee?: number; waived?: boolean; ftf?: boolean; network?: string; rules: EarningRule[]; benefits?: Benefit[] };
const card = (id: string, issuerId: string, name: string, programId: string, o: CardOpts): NormalizedCard => ({
  ...prov, id, issuerId, issuerName: ISSUERS[issuerId], programId, name, network: o.network ?? "Visa", variant: "personal",
  annualFeeCents: (o.fee ?? 0) * 100, feeWaivedFirstYear: o.waived ?? false, foreignTxFee: o.ftf ?? null, status: "active",
  rules: o.rules, benefits: o.benefits ?? [], welcomeOffers: [],
});

const ROTATING_TERMS = "Quarterly categories are announced by the issuer and must be activated each quarter. Stackwell does not have this quarter's categories on file.";

export const BUILTIN_CARDS: NormalizedCard[] = [
  card("chase-sapphire-preferred", "chase", "Chase Sapphire Preferred", "chase_ur", { fee: 95, ftf: false, rules: [
    base(1), cat("dining", 3, ["dining"]), cat("online-groceries", 3, ["online_groceries"], { exclusions: ["walmart", "target", "wholesale_clubs"] }), cat("streaming", 3, ["streaming"]), cat("travel", 2, ["travel", "transit"]), portal(5),
  ], benefits: [credit("hotel-credit", "Annual hotel credit (issuer travel portal)", 50, "year", "anniversary", { category: "hotels", terms: "Hotel stays booked through the issuer's travel portal." })] }),
  card("chase-sapphire-reserve", "chase", "Chase Sapphire Reserve", "chase_ur", { fee: 795, ftf: false, rules: [
    base(1), cat("dining", 3, ["dining"]), cat("flights-hotels-direct", 4, ["flights", "hotels"], { terms: "Flights and hotels booked directly with the airline or hotel." }), portal(8),
  ], benefits: [
    credit("travel-credit", "Annual travel credit", 300, "year", "anniversary", { category: "travel" }),
    credit("dining-credit", "Dining credit", 150, "half", "calendar", { category: "dining", terms: "Select restaurants only." }),
    credit("edit-credit", "Hotel collection credit", 250, "half", "calendar", { category: "hotels", terms: "Prepaid stays in the issuer's hotel collection, two-night minimum." }),
    perk("lounges", "Airport lounge access", "lounge_access", "Issuer lounges and a third-party lounge network membership."),
  ] }),
  card("chase-freedom-unlimited", "chase", "Chase Freedom Unlimited", "chase_ur", { ftf: true, rules: [base(1.5), cat("dining", 3, ["dining"]), cat("drugstores", 3, ["drugstores"]), portal(5)] }),
  card("chase-freedom-flex", "chase", "Chase Freedom Flex", "chase_ur", { network: "Mastercard", ftf: true, rules: [
    base(1), cat("dining", 3, ["dining"]), cat("drugstores", 3, ["drugstores"]), portal(5),
    rule("rotating", "rotating", 5, [], { capAmountCents: 150000, capPeriod: "quarter", requiresActivation: true, terms: ROTATING_TERMS }),
  ] }),
  card("amazon-prime-visa", "chase", "Prime Visa", "cash", { ftf: false, rules: [
    base(1), cat("amazon", 5, [], { merchants: ["amazon", "whole_foods"], terms: "Requires an eligible Prime membership." }), cat("everyday", 2, ["dining", "gas", "transit"]),
  ] }),
  card("amex-gold", "amex", "American Express Gold Card", "amex_mr", { fee: 325, network: "Amex", ftf: false, rules: [
    base(1), cat("dining", 4, ["dining"], { capAmountCents: 5000000, capPeriod: "year" }), cat("groceries", 4, ["groceries"], { capAmountCents: 2500000, capPeriod: "year", terms: "U.S. supermarkets.", exclusions: ["walmart", "target", "wholesale_clubs"] }), cat("flights", 3, ["flights"], { terms: "Booked directly with airlines or through the issuer's travel site." }), portal(2, ["hotels"]),
  ], benefits: [
    credit("dining-credit", "Monthly dining credit", 10, "month", "calendar", { category: "dining", requiresEnrollment: true, terms: "Select dining partners only." }),
    credit("uber-cash", "Monthly Uber Cash", 10, "month", "calendar", { category: "transit", terms: "Card must be added to the Uber account. U.S. rides and eats." }),
    credit("resy-credit", "Resy credit", 50, "half", "calendar", { category: "dining", requiresEnrollment: true }),
  ] }),
  card("amex-platinum", "amex", "American Express Platinum Card", "amex_mr", { fee: 895, network: "Amex", ftf: false, rules: [
    base(1), cat("flights", 5, ["flights"], { capAmountCents: 50000000, capPeriod: "year", terms: "Booked directly with airlines or through the issuer's travel site." }), portal(5, ["hotels"]),
  ], benefits: [
    credit("airline-fee", "Airline fee credit", 200, "year", "calendar", { category: "flights", requiresEnrollment: true, terms: "Incidental fees with one selected airline. Not airfare." }),
    credit("uber-cash", "Monthly Uber Cash", 15, "month", "calendar", { category: "transit", terms: "Card must be added to the Uber account." }),
    credit("hotel-credit", "Hotel credit", 300, "half", "calendar", { category: "hotels", terms: "Prepaid bookings in the issuer's hotel collections." }),
    credit("digital-entertainment", "Digital entertainment credit", 25, "month", "calendar", { category: "streaming", requiresEnrollment: true, terms: "Select streaming and news subscriptions." }),
    perk("lounges", "Airport lounge access", "lounge_access", "Issuer lounge collection and partner lounges."),
  ] }),
  card("amex-blue-cash-preferred", "amex", "Blue Cash Preferred", "cash", { fee: 95, waived: true, network: "Amex", ftf: true, rules: [
    base(1), cat("groceries", 6, ["groceries"], { capAmountCents: 600000, capPeriod: "year", terms: "U.S. supermarkets.", exclusions: ["walmart", "target", "wholesale_clubs"] }), cat("streaming", 6, ["streaming"]), cat("transit-gas", 3, ["transit", "gas"]),
  ], benefits: [credit("streaming-credit", "Monthly streaming bundle credit", 10, "month", "calendar", { category: "streaming", requiresEnrollment: true })] }),
  card("amex-blue-cash-everyday", "amex", "Blue Cash Everyday", "cash", { network: "Amex", ftf: true, rules: [
    base(1), cat("groceries", 3, ["groceries"], { capAmountCents: 600000, capPeriod: "year", exclusions: ["walmart", "target", "wholesale_clubs"] }), cat("online", 3, ["online_shopping"], { capAmountCents: 600000, capPeriod: "year" }), cat("gas", 3, ["gas"], { capAmountCents: 600000, capPeriod: "year" }),
  ] }),
  card("amex-delta-gold", "amex", "Delta SkyMiles Gold Card", "delta", { fee: 150, waived: true, network: "Amex", ftf: false, rules: [
    base(1), cat("delta", 2, [], { merchants: ["delta"] }), cat("dining-groceries", 2, ["dining", "groceries"]),
  ], benefits: [perk("checked-bag", "First checked bag free", "other", "On Delta flights for the cardholder and companions on the same reservation.")] }),
  card("capital-one-venture-x", "capital_one", "Capital One Venture X", "capone_miles", { fee: 395, ftf: false, rules: [
    base(2), rule("portal", "category", 10, ["hotels", "car_rental"], { channel: "issuer_portal" }), rule("portal-flights", "category", 5, ["flights", "vacation_rentals"], { channel: "issuer_portal" }),
  ], benefits: [
    credit("travel-credit", "Annual travel portal credit", 300, "year", "anniversary", { category: "travel", terms: "Bookings through the issuer's travel portal." }),
    perk("lounges", "Airport lounge access", "lounge_access", "Issuer lounges and a partner lounge network."),
  ] }),
  card("capital-one-venture", "capital_one", "Capital One Venture", "capone_miles", { fee: 95, ftf: false, rules: [base(2), rule("portal", "category", 5, ["hotels", "car_rental", "vacation_rentals"], { channel: "issuer_portal" })] }),
  card("capital-one-savor", "capital_one", "Capital One Savor", "cash", { network: "Mastercard", ftf: false, rules: [
    base(1), cat("everyday", 3, ["dining", "groceries", "entertainment", "streaming"], { exclusions: ["walmart", "target", "wholesale_clubs"] }),
  ] }),
  card("capital-one-quicksilver", "capital_one", "Capital One Quicksilver", "cash", { network: "Mastercard", ftf: false, rules: [base(1.5)] }),
  card("citi-double-cash", "citi", "Citi Double Cash", "cash", { network: "Mastercard", ftf: true, rules: [base(2)] }),
  card("citi-custom-cash", "citi", "Citi Custom Cash", "cash", { network: "Mastercard", ftf: true, rules: [
    base(1), rule("top", "top_category", 5, [], { choiceOptions: ["dining", "groceries", "gas", "travel", "transit", "streaming", "drugstores", "home_improvement", "fitness", "entertainment"], capAmountCents: 50000, capPeriod: "month", terms: "Applies automatically to your highest-spend eligible category each billing cycle." }),
  ] }),
  card("citi-strata-premier", "citi", "Citi Strata Premier", "citi_ty", { fee: 95, network: "Mastercard", ftf: false, rules: [
    base(1), cat("everyday", 3, ["flights", "hotels", "dining", "groceries", "gas", "ev_charging"]), portal(10, ["hotels", "car_rental"]),
  ], benefits: [credit("hotel-credit", "Annual hotel credit", 100, "year", "calendar", { category: "hotels", terms: "$100 off a single hotel stay of $500+ booked through the issuer's travel portal." })] }),
  card("citi-costco-anywhere", "citi", "Costco Anywhere Visa", "cash", { ftf: false, rules: [
    base(1), cat("gas", 4, ["gas", "ev_charging"], { capAmountCents: 700000, capPeriod: "year" }), cat("dining-travel", 3, ["dining", "travel"]), cat("costco", 2, [], { merchants: ["costco"] }),
  ], benefits: [perk("membership-req", "Requires Costco membership", "other", "An active Costco membership is required to hold the card. Rewards are issued once a year as a certificate.")] }),
  card("wells-fargo-active-cash", "wells_fargo", "Wells Fargo Active Cash", "cash", { ftf: true, rules: [base(2)] }),
  card("wells-fargo-autograph", "wells_fargo", "Wells Fargo Autograph", "wf_rewards", { ftf: false, rules: [base(1), cat("everyday", 3, ["dining", "travel", "gas", "transit", "streaming", "utilities"], { terms: "Utilities bonus covers phone plans only." })] }),
  card("discover-it-cash-back", "discover", "Discover it Cash Back", "cash", { network: "Discover", ftf: false, rules: [
    base(1), rule("rotating", "rotating", 5, [], { capAmountCents: 150000, capPeriod: "quarter", requiresActivation: true, terms: ROTATING_TERMS }),
  ] }),
  card("boa-customized-cash", "bank_of_america", "Bank of America Customized Cash Rewards", "cash", { ftf: true, rules: [
    base(1),
    rule("choice", "choice", 3, [], { choiceOptions: ["gas", "online_shopping", "dining", "travel", "drugstores", "home_improvement"], capAmountCents: 250000, capPeriod: "quarter", capGroup: "combined", terms: "You pick one category; it can be changed once per calendar month. The quarterly cap is shared with the 2% tier." }),
    cat("groceries-clubs", 2, ["groceries", "wholesale_clubs"], { capAmountCents: 250000, capPeriod: "quarter", capGroup: "combined" }),
  ] }),
];

export const builtinAdapter: CatalogAdapter = {
  info: {
    id: BUILTIN_SOURCE_ID,
    name: "Stackwell sample catalog",
    url: null,
    license: "Project-owned (same license as this repository)",
    licenseStatus: "owned",
    notes: "Starter data authored for this project. Unverified: not reviewed against current issuer terms.",
  },
  availability: () => ({ enabled: true, reason: "Project-owned data." }),
  async fetch(): Promise<CatalogFetchResult> {
    return { cards: BUILTIN_CARDS, programs: PROGRAMS, issuers: Object.entries(ISSUERS).map(([id, name]) => ({ id, name })), warnings: [], revision: "builtin-1" };
  },
};
