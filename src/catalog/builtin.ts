/**
 * Stackwell's own starter catalog, authored for this project.
 *
 * REVIEW STATUS: on 2026-11-15 each card was checked against its issuer's public product page (the URL in
 * `src`). Fees, earning rates, caps, and credits stated on that page were corrected here and are marked
 * `verified` with that URL and date. This was a review of the marketing page by an automated agent, not of
 * the full cardmember agreement, so anything the page did not state is wrapped in `unconfirmed(...)` and stays
 * `unverified`. Terms change often: re-review before relying on a date older than a few months.
 * Card and issuer names identify the products only.
 */
import type { Benefit, EarningRule, NormalizedCard, WelcomeOffer } from "@/domain/types";
import type { CatalogAdapter, CatalogFetchResult } from "./adapter";
import { PROGRAMS } from "./programs";
import ISSUER_DATA from "./data/issuer-cards.json";

export const BUILTIN_SOURCE_ID = "stackwell-sample";
export const BUILTIN_REVIEWED = "2026-11-15";
const prov = { sourceId: BUILTIN_SOURCE_ID, sourceUrl: null, lastReviewed: null, verification: "unverified" as const, effectiveFrom: null, effectiveTo: null };

type RuleOpts = Partial<Pick<EarningRule, "merchants" | "channel" | "capAmountCents" | "capPeriod" | "capGroup" | "terms" | "exclusions" | "requiresActivation" | "choiceOptions" | "selectCount" | "cycle" | "effectiveTo">>;
const rule = (key: string, kind: EarningRule["kind"], multiplier: number, categories: string[], o: RuleOpts = {}): EarningRule => ({
  ...prov, key, kind, multiplier, categories, merchants: [], choiceOptions: [], selectCount: 1, channel: "any", requiresActivation: false, exclusions: [], cycle: null, ...o,
});
const base = (x: number) => rule("base", "base", x, []);
const cat = (key: string, x: number, categories: string[], o: RuleOpts = {}) => rule(key, "category", x, categories, o);
const portal = (x: number, categories: string[] = ["travel"], key = "portal") => rule(key, "category", x, categories, { channel: "issuer_portal", terms: "Only for bookings made through the issuer's travel portal." });

type BenOpts = Partial<Pick<Benefit, "description" | "requiresEnrollment" | "eligibility" | "terms" | "periodCount" | "category" | "type" | "effectiveTo">>;
const credit = (key: string, name: string, dollars: number, periodUnit: Benefit["periodUnit"], anchor: Benefit["anchor"], o: BenOpts = {}): Benefit => ({
  ...prov, key, name, type: "statement_credit", category: "other", amountCents: Math.round(dollars * 100), periodUnit, periodCount: 1, anchor, isOneTime: false, requiresEnrollment: false, ...o,
});
const perk = (key: string, name: string, type: string, description: string): Benefit => ({
  ...prov, key, name, description, type, category: "travel", amountCents: null, periodUnit: null, periodCount: 1, anchor: null, isOneTime: false, requiresEnrollment: false,
});
const travelerCredit = () => credit("trusted-traveler", "Global Entry / TSA PreCheck fee credit", 120, "year", "anniversary", { periodCount: 4, category: "travel", type: "trusted_traveler_credit", terms: "One application fee credit every four years." });
const welcome = (description: string, bonusAmount: number, bonusUnit: WelcomeOffer["bonusUnit"], spendDollars: number, windowMonths: number): WelcomeOffer => ({ ...prov, description, bonusAmount, bonusUnit, spendRequiredCents: spendDollars * 100, windowMonths, expiresOn: null });

/** Marks a rule or benefit that the issuer's page did not state. It keeps `unverified` status even on a reviewed card. */
const KEEP = new WeakSet<object>();
const unconfirmed = <T extends object>(x: T): T => { KEEP.add(x); return x; };

const ISSUERS: Record<string, string> = {
  chase: "Chase", amex: "American Express", capital_one: "Capital One", citi: "Citi", wells_fargo: "Wells Fargo", discover: "Discover", bank_of_america: "Bank of America", us_bank: "U.S. Bank", barclays: "Barclays",
};

type CardOpts = { fee?: number | null; waived?: boolean; ftf?: boolean | null; network?: string; status?: NormalizedCard["status"]; src?: string; reviewedOnly?: boolean; rules: EarningRule[]; benefits?: Benefit[]; offers?: WelcomeOffer[] };
const card = (id: string, issuerId: string, name: string, programId: string, o: CardOpts): NormalizedCard => {
  // A card with `src` was reviewed against that page. `reviewedOnly` records the review without vouching for the terms.
  const reviewed = o.src ? { sourceUrl: o.src, lastReviewed: BUILTIN_REVIEWED } : {};
  const ok = o.src && !o.reviewedOnly ? { ...reviewed, verification: "verified" as const } : reviewed;
  const stamp = <T extends object>(x: T): T => (KEEP.has(x) ? x : { ...x, ...ok });
  return {
    ...prov, ...ok, id, issuerId, issuerName: ISSUERS[issuerId], programId, name, network: o.network ?? "Visa", variant: "personal",
    annualFeeCents: o.fee === null ? null : (o.fee ?? 0) * 100, feeWaivedFirstYear: o.waived ?? false, foreignTxFee: o.ftf ?? null, status: o.status ?? "active",
    rules: o.rules.map(stamp), benefits: (o.benefits ?? []).map(stamp), welcomeOffers: (o.offers ?? []).map(stamp),
  };
};

const ROTATING_TERMS = "Quarterly categories are announced by the issuer and must be activated each quarter. Stackwell does not have this quarter's categories on file.";
const CHASE = "https://creditcards.chase.com";
const AMEX = "https://www.americanexpress.com/us/credit-cards/card";
const CAPONE = "https://www.capitalone.com/credit-cards";
const CITI = "https://www.citi.com/credit-cards";
const WF = "https://creditcards.wellsfargo.com";
const GROCERY_EXCLUSIONS = ["walmart", "target", "wholesale_clubs"];

export const BUILTIN_CARDS: NormalizedCard[] = [
  card("chase-sapphire-preferred", "chase", "Chase Sapphire Preferred", "chase_ur", { fee: 95, ftf: false, src: `${CHASE}/rewards-credit-cards/sapphire/preferred`, rules: [
    base(1), cat("dining", 3, ["dining"], { terms: "Restaurants, including takeout and eligible delivery services." }),
    cat("online-groceries", 3, ["online_groceries"], { exclusions: GROCERY_EXCLUSIONS }), cat("streaming", 3, ["streaming"], { terms: "Select top streaming services." }),
    cat("gas-ev-rentals", 3, ["gas", "ev_charging", "vacation_rentals"], { terms: "Gas stations, EV charging, and vacation homes at select top brands." }),
    cat("travel", 2, ["travel"]), portal(5),
  ], benefits: [
    credit("hotel-credit", "Annual Chase Travel hotel credit", 100, "year", "anniversary", { category: "hotels", terms: "Applied automatically to hotel stays booked through Chase Travel." }),
    travelerCredit(),
  ], offers: [welcome("75,000 points after $5,000 in purchases in the first 3 months", 75000, "points", 5000, 3)] }),

  card("chase-sapphire-reserve", "chase", "Chase Sapphire Reserve", "chase_ur", { fee: 795, ftf: false, src: `${CHASE}/rewards-credit-cards/sapphire/reserve`, rules: [
    base(1), cat("dining", 3, ["dining"]), cat("flights-hotels-direct", 4, ["flights", "hotels"], { terms: "Flights and hotels booked directly with the airline or hotel." }), portal(8),
  ], benefits: [
    credit("travel-credit", "Annual travel credit", 300, "year", "anniversary", { category: "travel", terms: "Applied automatically to travel purchases. Purchases covered by the credit earn no points." }),
    credit("dining-credit", "Dining credit", 150, "half", "calendar", { category: "dining", terms: "Select restaurants in the OpenTable Exclusive Tables program." }),
    credit("edit-credit", "The Edit hotel credit", 500, "year", "calendar", { category: "hotels", terms: "Up to $250 per prepaid stay of two nights or more booked through The Edit by Chase Travel." }),
    credit("stubhub-credit", "StubHub credit", 150, "half", "calendar", { category: "entertainment", requiresEnrollment: true, effectiveTo: "2027-12-31", terms: "Activation required. StubHub and viagogo purchases." }),
    credit("lyft-credit", "Lyft credit", 10, "month", "calendar", { category: "transit", effectiveTo: "2027-09-30", terms: "Card must be added to the Lyft app. Rideshare rides only." }),
    credit("peloton-credit", "Peloton membership credit", 10, "month", "calendar", { category: "fitness", requiresEnrollment: true, effectiveTo: "2027-12-31", terms: "Activation required. Eligible Peloton memberships only." }),
    travelerCredit(),
    perk("lounges", "Airport lounge access", "lounge_access", "Issuer lounges and a third-party lounge network membership."),
  ], offers: [welcome("100,000 points after $6,000 in purchases in the first 3 months", 100000, "points", 6000, 3)] }),

  card("chase-freedom-unlimited", "chase", "Chase Freedom Unlimited", "chase_ur", { src: `${CHASE}/cash-back-credit-cards/freedom/unlimited`, rules: [base(1.5), cat("dining", 3, ["dining"]), cat("drugstores", 3, ["drugstores"]), portal(5)],
    offers: [welcome("$200 bonus after $500 in purchases in the first 3 months", 200, "cash", 500, 3)] }),

  card("chase-freedom-flex", "chase", "Chase Freedom Flex", "chase_ur", { network: "Mastercard", ftf: false, src: `${CHASE}/cash-back-credit-cards/freedom/flex`, rules: [
    base(1), cat("dining", 3, ["dining"]), cat("drugstores", 3, ["drugstores"]), portal(5),
    rule("rotating", "rotating", 5, ["groceries", "dining"], { cycle: "2026-Q4", capAmountCents: 150000, capPeriod: "quarter", requiresActivation: true, exclusions: ["walmart", "target"], terms: "October to December 2026: grocery stores (excluding Walmart and Target) and dining. Must be activated each quarter; 1% after the first $1,500 in combined purchases." }),
  ], offers: [welcome("$200 bonus after $500 in purchases in the first 3 months", 200, "cash", 500, 3)] }),

  card("amazon-prime-visa", "chase", "Prime Visa", "cash", { ftf: false, src: `${CHASE}/cash-back-credit-cards/amazon-prime-rewards`, rules: [
    base(1), cat("amazon", 5, [], { merchants: ["amazon", "whole_foods"], terms: "With an eligible Prime membership; 3% without. Excludes Amazon Pay and international Amazon sites." }),
    portal(5), cat("everyday", 2, ["gas", "dining", "transit"], { terms: "Gas stations, restaurants, and local transit and commuting, including rideshare." }),
  ] }),

  card("amex-gold", "amex", "American Express Gold Card", "amex_mr", { fee: 325, network: "Amex", ftf: false, src: `${AMEX}/gold-card/`, rules: [
    base(1), cat("dining", 4, ["dining"], { capAmountCents: 5000000, capPeriod: "year", terms: "Restaurants worldwide." }),
    cat("groceries", 4, ["groceries"], { capAmountCents: 2500000, capPeriod: "year", terms: "U.S. supermarkets.", exclusions: GROCERY_EXCLUSIONS }),
    cat("flights", 3, ["flights"], { terms: "Booked directly with airlines or through Amex Travel." }),
    portal(5, ["hotels"]), portal(2, ["car_rental", "cruises"], "portal-cars"),
  ], benefits: [
    credit("dining-credit", "Monthly dining credit", 10, "month", "calendar", { category: "dining", requiresEnrollment: true, terms: "Grubhub (including Seamless), Buffalo Wild Wings, Five Guys, The Cheesecake Factory, and Wonder." }),
    credit("uber-cash", "Monthly Uber Cash", 10, "month", "calendar", { category: "transit", terms: "Card must be added to the Uber account. U.S. rides and orders." }),
    credit("resy-credit", "Resy credit", 50, "half", "calendar", { category: "dining", requiresEnrollment: true, terms: "Qualifying U.S. Resy restaurants." }),
    credit("dunkin-credit", "Monthly Dunkin' credit", 7, "month", "calendar", { category: "dining", requiresEnrollment: true, terms: "U.S. Dunkin' locations." }),
    perk("hotel-collection", "The Hotel Collection credit", "other", "$100 credit toward eligible charges on stays of two nights or more booked through Amex Travel."),
  ] }),

  card("amex-platinum", "amex", "American Express Platinum Card", "amex_mr", { fee: 895, network: "Amex", ftf: false, src: `${AMEX}/platinum/`, rules: [
    unconfirmed(base(1)), cat("flights", 5, ["flights"], { capAmountCents: 50000000, capPeriod: "year", terms: "Booked directly with airlines or through American Express Travel." }), portal(5, ["hotels"]),
  ], benefits: [
    credit("hotel-credit", "Hotel credit", 300, "half", "calendar", { category: "hotels", terms: "Prepaid Fine Hotels + Resorts or The Hotel Collection bookings through American Express Travel. The Hotel Collection requires two nights." }),
    credit("uber-cash", "Monthly Uber Cash", 15, "month", "calendar", { category: "transit", terms: "Card must be added to the Uber account. Plus a $20 bonus in December, not tracked here." }),
    credit("uber-one", "Uber One credit", 120, "year", "calendar", { category: "transit", terms: "After purchasing an auto-renewing Uber One membership with the card." }),
    credit("airline-fee", "Airline fee credit", 200, "year", "calendar", { category: "flights", requiresEnrollment: true, terms: "Incidental fees with one selected airline. Not airfare." }),
    credit("clear-credit", "CLEAR+ credit", 219, "year", "calendar", { category: "travel", terms: "Auto-renewing CLEAR+ membership, excluding taxes and fees." }),
    credit("resy-credit", "Resy credit", 100, "quarter", "calendar", { category: "dining", requiresEnrollment: true, terms: "Qualifying U.S. Resy restaurants." }),
    credit("digital-entertainment", "Digital entertainment credit", 25, "month", "calendar", { category: "streaming", requiresEnrollment: true, terms: "Participating streaming and news partners." }),
    credit("lululemon-credit", "lululemon credit", 75, "quarter", "calendar", { category: "online_shopping", requiresEnrollment: true, terms: "U.S. lululemon stores (excluding outlets) and lululemon.com." }),
    credit("walmart-plus", "Walmart+ membership credit", 12.95, "month", "calendar", { category: "superstores", terms: "One auto-renewing monthly Walmart+ membership, plus applicable taxes." }),
    travelerCredit(),
    perk("lounges", "Airport lounge access", "lounge_access", "The Global Lounge Collection."),
  ] }),

  card("amex-blue-cash-preferred", "amex", "Blue Cash Preferred", "cash", { fee: 95, waived: true, network: "Amex", ftf: true, src: `${AMEX}/blue-cash-preferred/`, rules: [
    base(1), cat("groceries", 6, ["groceries"], { capAmountCents: 600000, capPeriod: "year", terms: "U.S. supermarkets.", exclusions: GROCERY_EXCLUSIONS }),
    cat("streaming", 6, ["streaming"], { terms: "Select U.S. streaming subscriptions." }), cat("transit-gas", 3, ["transit", "gas"], { terms: "Transit including taxis, rideshare, parking, tolls, trains, and buses; U.S. gas stations." }),
  ], benefits: [credit("streaming-credit", "Monthly Disney streaming credit", 10, "month", "calendar", { category: "streaming", requiresEnrollment: true, terms: "Disney+, Hulu, or ESPN subscription or bundle purchased at the provider's site." })] }),

  card("amex-blue-cash-everyday", "amex", "Blue Cash Everyday", "cash", { network: "Amex", src: `${AMEX}/blue-cash-everyday/`, rules: [
    base(1), cat("groceries", 3, ["groceries"], { capAmountCents: 600000, capPeriod: "year", terms: "U.S. supermarkets.", exclusions: GROCERY_EXCLUSIONS }),
    cat("online", 3, ["online_shopping"], { capAmountCents: 600000, capPeriod: "year", terms: "U.S. online retail purchases." }), cat("gas", 3, ["gas"], { capAmountCents: 600000, capPeriod: "year", terms: "U.S. gas stations." }),
  ], benefits: [credit("streaming-credit", "Monthly Disney streaming credit", 7, "month", "calendar", { category: "streaming", requiresEnrollment: true })] }),

  card("amex-delta-gold", "amex", "Delta SkyMiles Gold Card", "delta", { fee: 150, waived: true, network: "Amex", ftf: false, src: `${AMEX}/delta-skymiles-gold-american-express-card/`, rules: [
    base(1), cat("delta", 2, [], { merchants: ["delta"], terms: "Purchases made directly with Delta." }), cat("dining-groceries", 2, ["dining", "groceries"], { terms: "Restaurants, including U.S. takeout and delivery, and U.S. supermarkets." }),
  ], benefits: [
    credit("delta-stays", "Delta Stays credit", 100, "year", "calendar", { category: "hotels", terms: "Prepaid hotels or vacation rentals booked through Delta Stays on delta.com.", eligibility: "The page says per year; calendar year is assumed." }),
    credit("rideshare-credit", "Monthly rideshare credit", 10, "month", "calendar", { category: "transit", requiresEnrollment: true, eligibility: "Starts after your first card renewal.", terms: "U.S. rideshare purchases with select providers." }),
    perk("flight-credit", "$200 Delta flight credit", "other", "After $10,000 in eligible purchases in a calendar year."),
    perk("checked-bag", "First checked bag free", "other", "On Delta flights; second bag free on domestic Delta flights."),
  ] }),

  card("capital-one-venture-x", "capital_one", "Capital One Venture X", "capone_miles", { fee: 395, ftf: false, src: `${CAPONE}/venture-x/`, rules: [
    base(2), rule("portal", "category", 10, ["hotels", "car_rental"], { channel: "issuer_portal", terms: "Booked through Capital One Travel." }), rule("portal-flights", "category", 5, ["flights", "vacation_rentals"], { channel: "issuer_portal", terms: "Booked through Capital One Travel." }),
  ], benefits: [
    unconfirmed(credit("travel-credit", "Annual travel portal credit", 300, "year", "anniversary", { category: "travel", terms: "Not stated on the issuer page reviewed. Confirm with Capital One." })),
    unconfirmed(perk("lounges", "Airport lounge access", "lounge_access", "Not stated on the issuer page reviewed.")),
  ] }),

  card("capital-one-venture", "capital_one", "Capital One Venture", "capone_miles", { fee: 95, ftf: false, src: `${CAPONE}/venture/`, rules: [base(2), rule("portal", "category", 5, ["hotels", "car_rental", "vacation_rentals"], { channel: "issuer_portal", terms: "Booked through Capital One Travel." })],
    benefits: [perk("trusted-traveler", "Global Entry / TSA PreCheck fee credit", "trusted_traveler_credit", "Up to $120 statement credit for the application fee. Frequency not stated on the issuer page.")],
    offers: [welcome("75,000 miles after $4,000 in purchases in the first 3 months, plus $300 for Capital One Travel bookings in year one", 75000, "miles", 4000, 3)] }),

  card("capital-one-savor", "capital_one", "Capital One Savor", "cash", { network: "Mastercard", ftf: false, src: `${CAPONE}/savor/`, rules: [
    base(1), cat("everyday", 3, ["dining", "groceries", "entertainment", "streaming"], { exclusions: ["walmart", "target"], terms: "Grocery stores exclude superstores such as Walmart and Target." }),
    rule("portal", "category", 5, ["hotels", "car_rental", "vacation_rentals"], { channel: "issuer_portal", terms: "Booked through Capital One Travel." }),
  ], offers: [welcome("$200 cash bonus after $500 in purchases in the first 3 months", 200, "cash", 500, 3)] }),

  card("capital-one-quicksilver", "capital_one", "Capital One Quicksilver", "cash", { network: "Mastercard", ftf: false, src: `${CAPONE}/quicksilver/`, rules: [base(1.5), rule("portal", "category", 5, ["hotels", "car_rental", "vacation_rentals"], { channel: "issuer_portal", terms: "Booked through Capital One Travel." })],
    offers: [welcome("$200 cash bonus after $500 in purchases in the first 3 months", 200, "cash", 500, 3)] }),

  card("citi-double-cash", "citi", "Citi Double Cash", "cash", { network: "Mastercard", ftf: true, src: `${CITI}/citi-double-cash-credit-card`, rules: [
    { ...base(2), terms: "1% when you buy plus 1% as you pay." }, rule("portal", "category", 5, ["hotels", "car_rental"], { channel: "issuer_portal", terms: "Total on hotels, car rentals, and attractions booked through Citi Travel." }),
  ] }),

  card("citi-custom-cash", "citi", "Citi Custom Cash", "cash", { network: "Mastercard", ftf: true, status: "discontinued", src: `${CITI}/citi-custom-cash-credit-card`, reviewedOnly: true, rules: [
    base(1), rule("top", "top_category", 5, [], { choiceOptions: ["dining", "groceries", "gas", "travel", "transit", "streaming", "drugstores", "home_improvement", "fitness", "entertainment"], capAmountCents: 50000, capPeriod: "month", terms: "Applies automatically to your highest-spend eligible category each billing cycle. The issuer stopped accepting applications on May 28, 2026 and no longer publishes these terms, so they could not be confirmed." }),
  ] }),

  card("citi-strata-premier", "citi", "Citi Strata Premier", "citi_ty", { fee: 95, network: "Mastercard", ftf: false, src: `${CITI}/citi-strata-premier-credit-card`, rules: [
    base(1), cat("everyday", 3, ["flights", "hotels", "dining", "groceries", "gas", "ev_charging"], { terms: "Air travel and other hotel purchases, restaurants, supermarkets, and gas and EV charging stations." }),
    rule("portal", "category", 10, ["hotels", "car_rental"], { channel: "issuer_portal", terms: "Hotels, car rentals, and attractions booked on cititravel.com." }),
  ], benefits: [credit("hotel-credit", "Annual hotel benefit", 100, "year", "calendar", { category: "hotels", terms: "$100 off one hotel stay of $500 or more (before taxes and fees) booked through Citi Travel, once per calendar year. Applied at booking." })] }),

  card("chase-world-of-hyatt", "chase", "World of Hyatt Credit Card", "hyatt", { fee: 95, src: `${CHASE}/travel-credit-cards/world-of-hyatt-credit-card`, rules: [
    base(1), cat("hyatt", 4, [], { merchants: ["hyatt"], terms: "Qualifying purchases at Hyatt hotels. Hyatt also awards up to 5 base points per $1 to World of Hyatt members, not counted here." }),
    cat("everyday", 2, ["dining", "flights", "transit", "fitness"], { terms: "Restaurants, airline tickets bought directly from airlines, local transit and commuting (including rideshare, tolls, parking), and fitness club and gym memberships." }),
  ], benefits: [
    perk("free-night", "Annual free night (Category 1–4)", "free_night_award", "One free night at a Category 1–4 Hyatt hotel after each cardmember anniversary, plus a second after $15,000 in purchases in a calendar year."),
    perk("tier-nights", "Elite tier-qualifying nights", "elite_status", "5 tier-qualifying nights each calendar year, plus 2 for every $5,000 spent. Discoverist status while the account is open."),
  ], offers: [welcome("30,000 points after $3,000 in purchases in the first 3 months, plus up to 30,000 more on everyday spend in the first 6 months", 30000, "points", 3000, 3)] }),

  card("citi-aadvantage-platinum-select", "citi", "Citi / AAdvantage Platinum Select", "aa", { fee: 99, waived: true, network: "Mastercard", ftf: false, src: `${CITI}/citi-aadvantage-platinum-elite-credit-card`, reviewedOnly: true, rules: [
    base(1), cat("american", 2, [], { merchants: ["american_airlines"], terms: "Eligible American Airlines purchases." }), cat("dining-gas", 2, ["dining", "gas"], { terms: "Restaurants, including takeout, and gas stations." }),
  ], benefits: [perk("checked-bag", "First checked bag free", "other", "On domestic American Airlines itineraries for you and up to 4 companions on the same reservation. Plus preferred boarding and 25% off inflight food and drinks.")] }),

  card("citi-costco-anywhere", "citi", "Costco Anywhere Visa", "cash", { ftf: false, src: `${CITI}/citi-costco-anywhere-visa-credit-card`, rules: [
    base(1), cat("costco-gas", 5, [], { merchants: ["costco_gas"], capAmountCents: 700000, capPeriod: "year", capGroup: "gas", terms: "Gas at Costco. Shares a $7,000 yearly cap with the 4% tier." }),
    cat("gas", 4, ["gas", "ev_charging"], { capAmountCents: 700000, capPeriod: "year", capGroup: "gas", terms: "Other eligible gas and EV charging." }),
    cat("dining-travel", 3, ["dining", "travel"], { terms: "Restaurants and eligible travel, including Costco Travel." }), cat("costco", 2, [], { merchants: ["costco"], terms: "Costco and Costco.com." }),
  ], benefits: [perk("membership-req", "Requires Costco membership", "other", "No annual fee with a paid Costco membership. Rewards are issued once a year as a certificate after the February statement.")] }),

  card("wells-fargo-active-cash", "wells_fargo", "Wells Fargo Active Cash", "cash", { ftf: true, src: `${WF}/active-cash-credit-card/`, rules: [base(2)], offers: [welcome("$100 cash rewards bonus after $500 in purchases in the first 3 months", 100, "cash", 500, 3)] }),

  card("wells-fargo-autograph", "wells_fargo", "Wells Fargo Autograph", "wf_rewards", { ftf: false, src: `${WF}/autograph-visa-credit-card/`, rules: [
    base(1), cat("everyday", 3, ["dining", "travel", "gas", "ev_charging", "transit", "streaming", "utilities"], { terms: "Restaurants, travel, gas and EV charging, transit, popular streaming services, and phone plans. The utilities category here covers phone plans only." }),
  ], offers: [welcome("20,000 points after $1,000 in purchases in the first 3 months", 20000, "points", 1000, 3)] }),

  card("discover-it-cash-back", "discover", "Discover it Cash Back", "cash", { network: "Discover", src: "https://www.discover.com/credit-cards/cash-back/it-card.html", rules: [
    base(1), rule("rotating", "rotating", 5, [], { capAmountCents: 150000, capPeriod: "quarter", requiresActivation: true, terms: ROTATING_TERMS }),
  ], offers: [welcome("$200 statement credit after $500 in purchases in the first 3 months, plus Cashback Match at the end of year one", 200, "cash", 500, 3)] }),

  card("boa-atmos-ascent", "bank_of_america", "Atmos Rewards Ascent Visa Signature", "alaska", { fee: 95, src: "https://www.bankofamerica.com/credit-cards/products/alaska-airlines-credit-card/", rules: [
    base(1), cat("alaska-hawaiian", 3, [], { merchants: ["alaska_airlines", "hawaiian_airlines"], terms: "Eligible Alaska Airlines and Hawaiian Airlines purchases." }),
    cat("everyday", 2, ["gas", "ev_charging", "streaming", "transit"], { terms: "Gas, EV charging, cable, streaming services, and local transit including rideshare. Cable is not modeled separately. Customers with an eligible Bank of America account get a 10% points bonus, not counted here." }),
  ], benefits: [
    perk("companion-fare", "Annual $99 Companion Fare", "companion_ticket", "Each account anniversary after $6,000 or more in purchases in the prior anniversary year. Plus taxes and fees from $23."),
    perk("checked-bag", "Free checked bag", "other", "For you and up to 6 guests on the same reservation when you pay for an Alaska or Hawaiian flight with the card. Plus preferred boarding and 20% back on inflight purchases."),
  ], offers: [welcome("70,000 points and a $99 Companion Fare after $2,500 in purchases in the first 90 days", 70000, "points", 2500, 3)] }),

  card("boa-customized-cash", "bank_of_america", "Bank of America Customized Cash Rewards", "cash", { src: "https://www.bankofamerica.com/credit-cards/products/cash-back-credit-card/", rules: [
    base(1),
    rule("choice", "choice", 3, [], { choiceOptions: ["gas", "ev_charging", "online_shopping", "dining", "travel", "drugstores", "home_improvement"], capAmountCents: 250000, capPeriod: "quarter", capGroup: "combined", terms: "You pick one category and can change it once per calendar month. The quarterly cap is shared with the 2% tier. New accounts earn an extra 3% in the chosen category for the first year, not counted here." }),
    cat("groceries-clubs", 2, ["groceries", "wholesale_clubs"], { capAmountCents: 250000, capPeriod: "quarter", capGroup: "combined" }),
  ], offers: [welcome("$200 online cash rewards bonus after $1,000 in purchases in the first 90 days", 200, "cash", 1000, 3)] }),
];

/* ---------- cards read from issuer listings (src/catalog/data/issuer-cards.json) ---------- */

interface DataRule { x: number; c?: string[]; m?: string[]; portal?: boolean; cap?: number; per?: "month" | "quarter" | "year"; t?: string; ex?: string[] }
interface DataCard {
  id: string; issuer: string; name: string; variant?: "business"; network?: string; fee: number | null; waived?: boolean; program: string; base?: number;
  rules: DataRule[]; credits?: { n: string; a: number; p: "month" | "quarter" | "half" | "year"; an: "calendar" | "anniversary"; e?: boolean }[];
  src: string; img?: string; ok: boolean; note?: string;
}

function fromData(d: DataCard): NormalizedCard {
  const rules: EarningRule[] = [
    ...(d.base != null ? [base(d.base)] : []),
    ...d.rules.map((r, i) => rule(`r${i}`, "category", r.x, r.c ?? [], {
      merchants: r.m ?? [], channel: r.portal ? "issuer_portal" : "any", capAmountCents: r.cap != null ? r.cap * 100 : null, capPeriod: r.per ?? null,
      terms: r.t ?? (r.portal ? "Only for bookings made through the issuer's travel portal." : undefined), exclusions: r.ex ?? [],
    })),
  ];
  const benefits = (d.credits ?? []).map((c, i) => credit(`c${i}`, c.n, c.a, c.p, c.an, { requiresEnrollment: !!c.e }));
  const net = d.network ?? (d.issuer === "amex" ? "Amex" : /mastercard/i.test(d.name) ? "Mastercard" : "Visa");
  const out = card(d.id, d.issuer, d.name, d.program, { fee: d.fee, waived: d.waived, network: net, src: d.src, reviewedOnly: !d.ok, rules, benefits });
  return { ...out, variant: d.variant ?? "personal", lastReviewed: ISSUER_DATA.reviewed, rules: out.rules.map((r) => ({ ...r, lastReviewed: ISSUER_DATA.reviewed })) };
}

/** Card-art URLs from the issuer data file, keyed by card id. */
export const DATA_IMAGES: Record<string, string> = Object.fromEntries((ISSUER_DATA.cards as DataCard[]).filter((c) => c.img).map((c) => [c.id, c.img!]));

BUILTIN_CARDS.push(...(ISSUER_DATA.cards as DataCard[]).filter((d) => !BUILTIN_CARDS.some((c) => c.id === d.id)).map(fromData));

export const builtinAdapter: CatalogAdapter = {
  info: {
    id: BUILTIN_SOURCE_ID,
    name: "Stackwell sample catalog",
    url: null,
    license: "Project-owned (same license as this repository)",
    licenseStatus: "owned",
    notes: `Starter data authored for this project. Reviewed against each issuer's public product page on ${BUILTIN_REVIEWED}; items a page did not state remain unverified.`,
  },
  availability: () => ({ enabled: true, reason: "Project-owned data." }),
  async fetch(): Promise<CatalogFetchResult> {
    return { cards: BUILTIN_CARDS, programs: PROGRAMS, issuers: Object.entries(ISSUERS).map(([id, name]) => ({ id, name })), warnings: [], revision: `builtin-${BUILTIN_REVIEWED}` };
  },
};
