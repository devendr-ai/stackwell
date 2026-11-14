/**
 * Adapter for https://github.com/fuermosi777/rewards
 *
 * LICENSE REVIEW (2026-11-14): the repository has no LICENSE file and GitHub reports no license,
 * so it is "all rights reserved" by default. Its README also states that card images were taken
 * from a third party's CDN. Consequences, enforced in code:
 *   1. The adapter is disabled unless the operator records written permission from the repository
 *      owner (CATALOG_FUERMOSI_ENABLED=true + CATALOG_FUERMOSI_PERMISSION_REF).
 *   2. No data from the repository is bundled in this project; it is fetched at import time only.
 *   3. `imageUrl` and data/assets are never read. No card art is imported under any setting.
 *   4. Every record is agent-authored upstream ("updatedBy": "agent"), so imports are marked
 *      `community`, never `verified`, and always land in the review queue.
 */
import { isKnownCategory } from "@/domain/categories";
import { MERCHANTS } from "@/domain/merchants";
import type { Benefit, EarningRule, NormalizedCard, WelcomeOffer } from "@/domain/types";
import { CatalogSourceDisabledError, type CatalogAdapter, type CatalogFetchResult } from "./adapter";
import { PROGRAMS } from "./programs";

export const FUERMOSI_SOURCE_ID = "fuermosi777-rewards";
const REPO = "fuermosi777/rewards";

/* ---------- upstream shapes (only the fields we read) ---------- */
interface UpPeriod { unit: "day" | "month" | "quarter" | "year"; count: number; anchor: "calendar" | "card_anniversary" | "membership_year" | "fixed_dates" }
interface UpRate { multiplier: number; rewardUnit: "points" | "cashback_percent" | "miles"; eligibleCategories: string[]; spendCap?: { amount?: number; period?: UpPeriod }; requiresActivation?: boolean; terms?: string; sourceUrl?: string }
interface UpBenefit {
  id: string; name: string; description?: string; benefitType: string; category: string; renewalPeriod?: UpPeriod; isOneTime?: boolean; terms?: string; sourceUrl?: string; lastVerified?: string;
  statementCreditDetail?: { amount: number };
  bonusCategoryDetail?: { multiplier: number; rewardUnit: string; eligibleCategories?: string[]; spendCap?: { amount?: number; period?: UpPeriod }; requiresActivation?: boolean; categorySelection?: { mode: "user_choice" | "issuer_rotating" | "automatic_top_category"; options: string[]; currentCycle?: string; selectCount?: number } };
}
export interface UpCard {
  id: string; issuerId: string; name: string; network: string; variant: "personal" | "business"; annualFee: { amount: number; waivedFirstYear?: boolean };
  foreignTransactionFee?: boolean; status: "active" | "discontinued" | "invite_only"; benefits: UpBenefit[]; earningRates?: UpRate[];
  sourceMeta?: { lastReviewedDate?: string; sourceUrls?: string[] }; _scaffoldHints?: unknown;
}
export interface UpBonus { cardId: string; currentOffers?: { rewardAmount: number; rewardUnit: string; spendRequirement?: number; timeframeDays?: number; expirationDate?: string; sourceUrl?: string }[]; sourceMeta?: { lastReviewedDate?: string; sourceUrls?: string[] } }

/* ---------- category mapping ---------- */
const CATEGORY_MAP: Record<string, string> = {
  dining: "dining", restaurants: "dining", food_delivery: "food_delivery",
  grocery_stores: "groceries", groceries: "groceries", us_supermarkets: "groceries", supermarkets: "groceries", online_groceries: "online_groceries",
  wholesale_clubs: "wholesale_clubs", gas_stations: "gas", gas: "gas", ev_charging: "ev_charging",
  travel: "travel", flights: "flights", airline: "flights", air_travel: "flights", airfare: "flights",
  hotels: "hotels", hotel: "hotels", rental_cars: "car_rental", car_rentals: "car_rental", vacation_rentals: "vacation_rentals", cruises: "cruises",
  transit: "transit", local_transit: "transit", rideshare: "rideshare", streaming: "streaming", entertainment: "entertainment",
  drugstores: "drugstores", online_shopping: "online_shopping", home_improvement: "home_improvement", department_stores: "department_stores",
  wireless: "utilities", internet_cable_phone: "utilities", utilities: "utilities", fitness_clubs: "fitness", fitness: "fitness",
  office_supply_stores: "office_supplies", office_supplies: "office_supplies", shipping: "shipping", us_shipping: "shipping", advertising: "advertising", rent: "rent",
};
const PORTAL = /(^|_)(chase_travel|amex_travel|capital_one_travel|citi_travel|us_bank_travel_center|travel_center|travel_portal)(_|$)/;
const MERCHANT_SLUGS: Record<string, string> = { amazon: "amazon", whole_foods: "whole_foods", lyft: "lyft", walgreens: "walgreens", peloton: "peloton", delta_purchases: "delta", united_airlines: "united", united_purchases: "united", american_airlines: "american_airlines", southwest_airlines: "southwest", marriott_bonvoy: "marriott", marriott_hotels: "marriott", hilton_portfolio: "hilton", hyatt_hotels: "hyatt", costco: "costco" };
const merchantIds = new Set(MERCHANTS.map((m) => m.id));

interface Mapped { categories: string[]; merchants: string[]; portal: boolean; unknown: string[] }
export function mapCategories(slugs: string[]): Mapped {
  const out: Mapped = { categories: [], merchants: [], portal: false, unknown: [] };
  for (const s of slugs) {
    if (s === "everything_else") continue;
    if (PORTAL.test(s)) {
      out.portal = true;
      const tail = s.replace(PORTAL, "_").replace(/^_+|_+$/g, "").replace(/^prepaid_/, "");
      out.categories.push(CATEGORY_MAP[tail] ?? "travel");
    } else if (CATEGORY_MAP[s]) out.categories.push(CATEGORY_MAP[s]);
    else if (MERCHANT_SLUGS[s] && merchantIds.has(MERCHANT_SLUGS[s])) out.merchants.push(MERCHANT_SLUGS[s]);
    else if (isKnownCategory(s)) out.categories.push(s);
    else out.unknown.push(s);
  }
  out.categories = [...new Set(out.categories)];
  return out;
}

const PROGRAM_HINTS: [RegExp, string][] = [
  [/delta|skymiles/i, "delta"], [/united/i, "united"], [/aadvantage|american airlines/i, "aa"], [/southwest/i, "southwest"], [/alaska|atmos|hawaiian/i, "alaska"], [/jetblue/i, "jetblue"],
  [/marriott|bonvoy/i, "marriott"], [/hilton/i, "hilton"], [/hyatt/i, "hyatt"], [/ihg/i, "ihg"], [/bilt/i, "bilt"],
];
const ISSUER_PROGRAM: Record<string, string> = { chase: "chase_ur", "american-express": "amex_mr", "capital-one": "capone_miles", citi: "citi_ty", "wells-fargo": "wf_rewards", "u-s-bank": "usbank_points", "bank-of-america": "boa_points" };

export function inferProgram(card: UpCard): string {
  const units = new Set((card.earningRates ?? []).map((r) => r.rewardUnit));
  if (units.size > 0 && [...units].every((u) => u === "cashback_percent")) return "cash";
  for (const [re, id] of PROGRAM_HINTS) if (re.test(card.name)) return id;
  return ISSUER_PROGRAM[card.issuerId] ?? "other_points";
}

const capPeriod = (p?: UpPeriod): EarningRule["capPeriod"] => (!p || p.count !== 1 ? null : p.unit === "month" || p.unit === "quarter" || p.unit === "year" ? p.unit : null);

/** Pure mapping from one upstream card (+ bonus file) to the normalized model. Exported for tests. */
export function normalizeFuermosiCard(card: UpCard, bonus: UpBonus | null, issuerName: string): { card: NormalizedCard; warnings: string[] } {
  const warnings: string[] = [];
  const reviewed = card.sourceMeta?.lastReviewedDate ?? null;
  const prov = { sourceId: FUERMOSI_SOURCE_ID, sourceUrl: card.sourceMeta?.sourceUrls?.[0] ?? null, lastReviewed: reviewed, verification: "community" as const, effectiveFrom: null, effectiveTo: null };
  const rules: EarningRule[] = [];
  const blank = { merchants: [] as string[], choiceOptions: [] as string[], selectCount: 1, channel: "any" as const, requiresActivation: false, exclusions: [] as string[], cycle: null };

  (card.earningRates ?? []).forEach((r, i) => {
    const isBase = r.eligibleCategories.includes("everything_else");
    const m = mapCategories(r.eligibleCategories);
    const p = { ...prov, sourceUrl: r.sourceUrl ?? prov.sourceUrl };
    if (isBase) rules.push({ ...p, ...blank, key: `base-${i}`, kind: "base", multiplier: r.multiplier, categories: [], terms: r.terms ?? null });
    if (m.unknown.length) warnings.push(`${card.id}: unmapped categories ${m.unknown.join(", ")} (rule flagged)`);
    if (m.categories.length || m.merchants.length || m.unknown.length) {
      rules.push({
        ...p, ...blank, key: `rate-${i}`, kind: "category", multiplier: r.multiplier, categories: m.categories, merchants: m.merchants,
        channel: m.portal ? "issuer_portal" : "any", capAmountCents: r.spendCap?.amount != null ? Math.round(r.spendCap.amount * 100) : null, capPeriod: capPeriod(r.spendCap?.period),
        requiresActivation: !!r.requiresActivation, terms: r.terms ?? null,
        // A rule we could not fully map is flagged so the engine will not count it until an editor resolves it.
        verification: m.unknown.length && !m.categories.length && !m.merchants.length ? "flagged" : "community",
      });
    }
  });

  const benefits: Benefit[] = [];
  for (const b of card.benefits) {
    const p = { ...prov, sourceUrl: b.sourceUrl ?? prov.sourceUrl, lastReviewed: b.lastVerified ?? reviewed };
    const d = b.bonusCategoryDetail;
    if (b.benefitType === "bonus_category" && d) {
      const sel = d.categorySelection;
      const m = mapCategories(sel ? sel.options : d.eligibleCategories ?? []);
      if (m.unknown.length) warnings.push(`${card.id}/${b.id}: unmapped categories ${m.unknown.join(", ")}`);
      const kind: EarningRule["kind"] = !sel ? "category" : sel.mode === "user_choice" ? "choice" : sel.mode === "automatic_top_category" ? "top_category" : "rotating";
      rules.push({
        ...p, ...blank, key: b.id, kind, multiplier: d.multiplier,
        categories: kind === "category" || kind === "rotating" ? m.categories : [], merchants: kind === "category" ? m.merchants : [],
        choiceOptions: kind === "choice" || kind === "top_category" ? m.categories : [], selectCount: sel?.selectCount ?? 1,
        channel: m.portal ? "issuer_portal" : "any", capAmountCents: d.spendCap?.amount != null ? Math.round(d.spendCap.amount * 100) : null, capPeriod: capPeriod(d.spendCap?.period),
        requiresActivation: !!d.requiresActivation || kind === "rotating", cycle: sel?.currentCycle ?? null, terms: b.terms ?? b.description ?? null,
        verification: m.categories.length || m.merchants.length ? "community" : "flagged",
      });
      continue;
    }
    const rp = b.renewalPeriod;
    const fixed = rp?.anchor === "fixed_dates" || rp?.unit === "day";
    benefits.push({
      ...p, key: b.id, name: b.name, description: b.description ?? null, type: b.benefitType, category: b.category,
      amountCents: b.statementCreditDetail?.amount != null ? Math.round(b.statementCreditDetail.amount * 100) : null,
      periodUnit: rp && !fixed ? (rp.unit as Benefit["periodUnit"]) : null, periodCount: rp?.count ?? 1,
      anchor: rp && !fixed ? (rp.anchor === "calendar" ? "calendar" : "anniversary") : null,
      isOneTime: !!b.isOneTime, requiresEnrollment: /enroll/i.test(b.terms ?? ""), eligibility: rp?.anchor === "membership_year" ? "Resets on the issuer-defined membership year; treated as card anniversary." : null, terms: b.terms ?? null,
    });
  }

  const welcomeOffers: WelcomeOffer[] = (bonus?.currentOffers ?? []).map((o) => ({
    sourceId: FUERMOSI_SOURCE_ID, sourceUrl: o.sourceUrl ?? bonus?.sourceMeta?.sourceUrls?.[0] ?? null, lastReviewed: bonus?.sourceMeta?.lastReviewedDate ?? null, verification: "community",
    description: `${o.rewardAmount.toLocaleString("en-US")} ${o.rewardUnit === "cashback_percent" || o.rewardUnit === "cash" || o.rewardUnit === "usd" ? "dollars" : o.rewardUnit}${o.spendRequirement ? ` after $${o.spendRequirement.toLocaleString("en-US")} in purchases` : ""}${o.timeframeDays ? ` within ${o.timeframeDays} days` : ""}`,
    bonusAmount: o.rewardAmount, bonusUnit: o.rewardUnit === "miles" ? "miles" : o.rewardUnit === "points" ? "points" : "cash",
    spendRequiredCents: o.spendRequirement != null ? Math.round(o.spendRequirement * 100) : null, windowMonths: o.timeframeDays ? Math.round(o.timeframeDays / 30) : null, expiresOn: o.expirationDate ?? null,
  }));

  if (card._scaffoldHints) warnings.push(`${card.id}: carries unreviewed scaffold hints upstream; hints were ignored`);
  if (!rules.some((r) => r.kind === "base")) warnings.push(`${card.id}: no base earning rate upstream`);

  return {
    warnings,
    card: {
      ...prov, id: card.id, issuerId: card.issuerId.replace(/-/g, "_"), issuerName, programId: inferProgram(card), name: card.name.replace(/[®™℠]/g, "").trim(),
      network: card.network, variant: card.variant, annualFeeCents: Math.round(card.annualFee.amount * 100), feeWaivedFirstYear: !!card.annualFee.waivedFirstYear,
      foreignTxFee: card.foreignTransactionFee ?? null, status: card.status, rules, benefits, welcomeOffers,
    },
  };
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { "User-Agent": "stackwell-catalog-import" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return (await res.json()) as T;
}

export const fuermosiAdapter: CatalogAdapter = {
  info: {
    id: FUERMOSI_SOURCE_ID,
    name: "fuermosi777/rewards (GitHub)",
    url: `https://github.com/${REPO}`,
    license: "None published (all rights reserved by default)",
    licenseStatus: "unlicensed",
    notes: "No LICENSE file as of 2026-11-14. Data is agent-generated upstream. Upstream card images come from a third party and are never imported. Requires recorded permission from the repository owner before use.",
  },
  availability() {
    if (process.env.CATALOG_FUERMOSI_ENABLED !== "true") return { enabled: false, reason: "Disabled: the repository publishes no license. Obtain permission from its owner, then set CATALOG_FUERMOSI_ENABLED=true and CATALOG_FUERMOSI_PERMISSION_REF." };
    if (!process.env.CATALOG_FUERMOSI_PERMISSION_REF?.trim()) return { enabled: false, reason: "CATALOG_FUERMOSI_PERMISSION_REF is not set. Record where the owner's permission is documented." };
    return { enabled: true, reason: `Enabled by operator. Permission reference: ${process.env.CATALOG_FUERMOSI_PERMISSION_REF}` };
  },
  async fetch(): Promise<CatalogFetchResult> {
    const a = this.availability();
    if (!a.enabled) throw new CatalogSourceDisabledError(a.reason);
    const ref = process.env.CATALOG_FUERMOSI_REF || "main";
    const baseUrl = `https://raw.githubusercontent.com/${REPO}/${ref}/data`;
    const [index, issuers] = await Promise.all([
      getJson<{ cards: { id: string }[] }>(`${baseUrl}/index.json`),
      getJson<{ id: string; name: string }[]>(`${baseUrl}/issuers.json`),
    ]);
    const issuerName = new Map(issuers.map((i) => [i.id, i.name]));
    const cards: NormalizedCard[] = [];
    const warnings: string[] = [];
    const queue = [...index.cards];
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        try {
          const [c, b] = await Promise.all([getJson<UpCard>(`${baseUrl}/cards/${item.id}.json`), getJson<UpBonus>(`${baseUrl}/bonuses/${item.id}.json`).catch(() => null)]);
          const n = normalizeFuermosiCard(c, b, issuerName.get(c.issuerId) ?? c.issuerId);
          cards.push(n.card);
          warnings.push(...n.warnings);
        } catch (e) {
          warnings.push(`${item.id}: skipped (${(e as Error).message})`);
        }
      }
    }));
    cards.sort((x, y) => x.id.localeCompare(y.id));
    return { cards, programs: PROGRAMS, issuers: [...new Map(cards.map((c) => [c.issuerId, { id: c.issuerId, name: c.issuerName }])).values()], warnings, revision: ref };
  },
};
