/**
 * Reward recommendation engine. Pure functions only: no I/O, no clock access
 * (the purchase carries its own date), so every result is reproducible and testable.
 */
import { categoryCovers, categoryLabel } from "./categories";
import { quarterOf } from "./dates";
import { merchantById } from "./merchants";
import type { EarningRule, Program, Verification } from "./types";

export interface EngineCard {
  id: string;
  name: string;
  issuerName: string;
  program: Program;
  /** Cents per point in effect for this user (their override, else program default). */
  cpp: number;
  active: boolean;
  rules: EarningRule[];
  /** rule key -> categories the user picked (choice/top-category) or entered for the current quarter (rotating). */
  selections: Record<string, string[]>;
  /** rule key -> cycle the user confirmed activation for. */
  activations: Record<string, string>;
  /** cap key (capGroup ?? rule key) -> spend already counted against the cap in the current cap period, in cents. */
  capSpentCents: Record<string, number>;
}

export interface Purchase {
  amountCents: number;
  category: string;
  merchantId?: string | null;
  merchantName?: string | null;
  /** ISO date of the purchase. */
  date: string;
  /** True when booked through the card issuer's own travel portal. */
  viaPortal?: boolean;
}

export interface EngineOffer {
  id: string;
  cardId: string;
  merchantId?: string | null;
  merchantName: string;
  rewardKind: "percent" | "fixed_cash" | "fixed_points" | "points_per_dollar";
  rewardValue: number;
  maxRewardCents?: number | null;
  minSpendCents?: number | null;
  expiresOn?: string | null;
  status: "available" | "activated" | "used";
}

export interface Preference { mode: "max_value" | "cash" | "travel" | "program"; programId?: string | null; boostPct: number }

export interface Segment { amountCents: number; multiplier: number; ruleKey: string; reason: string }

export interface CardEvaluation {
  cardId: string;
  cardName: string;
  issuerName: string;
  programId: string;
  programName: string;
  programKind: Program["kind"];
  unitLabel: string;
  cpp: number;
  points: number;
  rewardValueCents: number;
  offerValueCents: number;
  totalValueCents: number;
  effectiveRatePct: number;
  appliedRuleKey: string | null;
  appliedRuleLabel: string;
  segments: Segment[];
  offer: { id: string; merchantName: string; valueCents: number; description: string } | null;
  /** Offers that would add value but are not counted (not activated, minimum spend not met). */
  pendingOffers: { id: string; valueCents: number; reason: string }[];
  /** Earning slots that might apply but cannot be confirmed from what we know. Never counted. */
  unresolved: string[];
  assumptions: string[];
  exclusions: string[];
  dataQuality: Verification;
  score: number;
  preferenceBoosted: boolean;
}

export interface Recommendation {
  purchase: Purchase;
  best: CardEvaluation | null;
  ranked: CardEvaluation[];
  summary: string;
  assumptions: string[];
}

export const capKey = (r: Pick<EarningRule, "capGroup" | "key">) => r.capGroup ?? r.key;

type Resolution =
  | { state: "ok"; categories: string[]; merchants?: string[]; exclusions?: string[] }
  | { state: "excluded"; reason: string }
  | { state: "unresolved"; reason: string };

/** Decide which categories a rule earns on, on a given date, for a given cardholder. */
export function resolveRule(rule: EarningRule, card: Pick<EngineCard, "selections" | "activations">, date: string): Resolution {
  if (rule.verification === "expired") return { state: "excluded", reason: "marked expired in the catalog" };
  if (rule.verification === "flagged") return { state: "excluded", reason: "flagged for conflicting information and awaiting review" };
  if (rule.effectiveTo && rule.effectiveTo < date) return { state: "excluded", reason: `ended ${rule.effectiveTo}` };
  if (rule.effectiveFrom && rule.effectiveFrom > date) return { state: "excluded", reason: `starts ${rule.effectiveFrom}` };

  if (rule.kind === "base" || rule.kind === "category") return { state: "ok", categories: rule.categories };

  if (rule.kind === "choice" || rule.kind === "top_category") {
    const picked = (card.selections[rule.key] ?? []).filter((c) => rule.choiceOptions.length === 0 || rule.choiceOptions.includes(c)).slice(0, rule.selectCount);
    if (picked.length === 0) {
      return {
        state: "unresolved",
        reason: rule.kind === "choice"
          ? `${rule.multiplier}x on a category you choose — tell us which one you selected with the issuer`
          : `${rule.multiplier}x on your top eligible category each cycle — set which category that usually is`,
      };
    }
    return { state: "ok", categories: picked };
  }

  // rotating
  const quarter = quarterOf(date);
  const userConfirmed = card.activations[rule.key] === quarter || card.activations[`${rule.key}@${quarter}`] === quarter;
  const cal = rule.calendar?.[quarter];
  if (cal && (cal.categories.length || cal.merchants?.length)) {
    if (rule.requiresActivation && !userConfirmed) return { state: "unresolved", reason: `${rule.multiplier}x on ${cal.title ?? "this quarter's categories"} for ${quarter} requires activation — activate with the issuer, then confirm in Stackwell` };
    return { state: "ok", categories: cal.categories, merchants: cal.merchants, exclusions: cal.exclusions };
  }
  if (rule.cycle === quarter && rule.categories.length > 0) {
    if (rule.requiresActivation && !userConfirmed) return { state: "unresolved", reason: `${rule.multiplier}x rotating categories for ${quarter} require activation — confirm you activated` };
    return { state: "ok", categories: rule.categories };
  }
  const entered = card.selections[rule.key] ?? [];
  if (userConfirmed && entered.length > 0) return { state: "ok", categories: entered };
  return { state: "unresolved", reason: `${rule.multiplier}x rotating categories for ${quarter} are not on file — enter this quarter's categories and confirm activation` };
}

function matches(rule: EarningRule, categories: string[], p: Purchase, extra?: { merchants?: string[]; exclusions?: string[] }): boolean {
  if (rule.channel === "issuer_portal" && !p.viaPortal) return false;
  const exclusions = extra?.exclusions?.length ? [...rule.exclusions, ...extra.exclusions] : rule.exclusions;
  if (p.merchantId && exclusions.includes(p.merchantId)) return false;
  if (exclusions.includes(p.category)) return false;
  if (rule.kind === "base") return true;
  if (p.merchantId && (rule.merchants.includes(p.merchantId) || extra?.merchants?.includes(p.merchantId))) return true;
  return categories.some((c) => categoryCovers(c, p.category));
}

/** True when a purchase would count toward this rule (used to compute cap usage from transactions). */
export function ruleApplies(rule: EarningRule, card: Pick<EngineCard, "selections" | "activations">, p: Purchase): boolean {
  if (rule.kind === "base") return false;
  const r = resolveRule(rule, card, p.date);
  return r.state === "ok" && matches(rule, r.categories, p, r);
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

function offerMatches(o: EngineOffer, p: Purchase): boolean {
  if (o.status === "used") return false;
  if (o.expiresOn && o.expiresOn < p.date) return false;
  if (o.merchantId && p.merchantId) return o.merchantId === p.merchantId;
  const name = p.merchantName ?? merchantById(p.merchantId)?.name;
  return !!name && norm(name) === norm(o.merchantName);
}

/** Face value of an offer for this purchase, ignoring activation state. */
export function offerValueCents(o: EngineOffer, amountCents: number, cpp: number): number {
  if (o.minSpendCents && amountCents < o.minSpendCents) return 0;
  let v = 0;
  if (o.rewardKind === "percent") v = (amountCents * o.rewardValue) / 100;
  else if (o.rewardKind === "fixed_cash") v = o.rewardValue * 100;
  else if (o.rewardKind === "fixed_points") v = o.rewardValue * cpp;
  else v = (amountCents / 100) * o.rewardValue * cpp;
  if (o.maxRewardCents != null) v = Math.min(v, o.maxRewardCents);
  return v;
}

function describeOffer(o: EngineOffer): string {
  const cap = o.maxRewardCents != null ? ` (up to $${(o.maxRewardCents / 100).toFixed(2)})` : "";
  const min = o.minSpendCents ? ` on $${(o.minSpendCents / 100).toFixed(0)}+` : "";
  switch (o.rewardKind) {
    case "percent": return `${o.rewardValue}% back${min}${cap}`;
    case "fixed_cash": return `$${o.rewardValue} back${min}`;
    case "fixed_points": return `${o.rewardValue.toLocaleString("en-US")} bonus points${min}`;
    default: return `+${o.rewardValue} points per $1${min}${cap}`;
  }
}

function ruleLabel(rule: EarningRule, categories: string[], p: Purchase): string {
  if (rule.kind === "base") return "base rate on all purchases";
  if (p.merchantId && rule.merchants.includes(p.merchantId)) return `${merchantById(p.merchantId)?.name ?? "this merchant"} purchases`;
  const hit = categories.find((c) => categoryCovers(c, p.category)) ?? categories[0];
  const label = categoryLabel(hit ?? p.category).toLowerCase();
  const prefix = rule.kind === "rotating" ? "rotating category: " : rule.kind === "choice" ? "your chosen category: " : rule.kind === "top_category" ? "your top category: " : "";
  return prefix + label + (rule.channel === "issuer_portal" ? " booked through the issuer's travel portal" : "");
}

const STALE_DAYS = 180;
const daysSince = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const fmt$ = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export function evaluateCard(card: EngineCard, p: Purchase, offers: EngineOffer[], pref: Preference): CardEvaluation {
  const assumptions: string[] = [];
  const exclusions: string[] = [];
  const unresolved: string[] = [];

  const base = card.rules.filter((r) => r.kind === "base" && resolveRule(r, card, p.date).state === "ok").sort((a, b) => b.multiplier - a.multiplier)[0];
  const baseMult = base?.multiplier ?? 0;
  if (!base) assumptions.push("No base earning rate is on file for this card, so non-bonus spend is counted as earning nothing.");

  let bestPoints = (p.amountCents / 100) * baseMult;
  let bestRule: EarningRule | undefined = base;
  let bestCats: string[] = [];
  let bestSegments: Segment[] = base ? [{ amountCents: p.amountCents, multiplier: baseMult, ruleKey: base.key, reason: "base rate" }] : [];

  for (const rule of card.rules) {
    if (rule.kind === "base") continue;
    const res = resolveRule(rule, card, p.date);
    if (res.state === "excluded") {
      const wouldMatch = matches(rule, rule.categories.length ? rule.categories : rule.choiceOptions, p);
      if (wouldMatch) exclusions.push(`${rule.multiplier}x rule not counted: ${res.reason}.`);
      continue;
    }
    if (res.state === "unresolved") {
      const menu = rule.choiceOptions.length ? rule.choiceOptions : rule.categories;
      const couldMatch = menu.length === 0 || menu.some((c) => categoryCovers(c, p.category));
      if (couldMatch && (rule.channel !== "issuer_portal" || p.viaPortal)) unresolved.push(res.reason);
      continue;
    }
    if (!matches(rule, res.categories, p, res)) {
      if (rule.channel === "issuer_portal" && !p.viaPortal && res.categories.some((c) => categoryCovers(c, p.category))) {
        exclusions.push(`${rule.multiplier}x applies only when booked through the issuer's travel portal — not counted.`);
      }
      continue;
    }
    let cappedCents = p.amountCents;
    if (rule.capAmountCents != null) {
      const spent = card.capSpentCents[capKey(rule)] ?? 0;
      cappedCents = Math.max(0, Math.min(p.amountCents, rule.capAmountCents - spent));
    }
    const restCents = p.amountCents - cappedCents;
    const points = (cappedCents / 100) * rule.multiplier + (restCents / 100) * baseMult;
    if (points > bestPoints + 1e-9) {
      bestPoints = points;
      bestRule = rule;
      bestCats = res.categories;
      bestSegments = [];
      if (cappedCents > 0) bestSegments.push({ amountCents: cappedCents, multiplier: rule.multiplier, ruleKey: rule.key, reason: ruleLabel(rule, res.categories, p) });
      if (restCents > 0) bestSegments.push({ amountCents: restCents, multiplier: baseMult, ruleKey: base?.key ?? "none", reason: `over the ${fmt$(rule.capAmountCents!)} per-${rule.capPeriod ?? "period"} cap, earns the base rate` });
    }
  }

  const rewardValueCents = bestPoints * card.cpp;

  // Offers: at most one per purchase per card; only activated offers are counted.
  let offer: CardEvaluation["offer"] = null;
  const pendingOffers: CardEvaluation["pendingOffers"] = [];
  const candidates = offers.filter((o) => o.cardId === card.id && offerMatches(o, p));
  let bestOfferValue = 0;
  for (const o of candidates) {
    const face = offerValueCents({ ...o, minSpendCents: null }, p.amountCents, card.cpp);
    const v = offerValueCents(o, p.amountCents, card.cpp);
    if (v === 0 && face > 0) { pendingOffers.push({ id: o.id, valueCents: face, reason: `${describeOffer(o)} — purchase is below the ${fmt$(o.minSpendCents!)} minimum` }); continue; }
    if (o.status !== "activated") { pendingOffers.push({ id: o.id, valueCents: v, reason: `${describeOffer(o)} — not activated yet, so not counted` }); continue; }
    if (v > bestOfferValue) { bestOfferValue = v; offer = { id: o.id, merchantName: o.merchantName, valueCents: v, description: describeOffer(o) }; }
  }
  if (candidates.filter((o) => o.status === "activated").length > 1) assumptions.push("More than one activated offer matches; only the most valuable one is counted.");

  if (bestRule) {
    if (bestRule.verification === "unverified") assumptions.push("Earning rate comes from unverified sample catalog data — confirm with your issuer.");
    else if (bestRule.verification === "community") assumptions.push("Earning rate comes from a community-maintained source that has not been verified against issuer terms.");
    if (bestRule.lastReviewed && daysSince(bestRule.lastReviewed, p.date) > STALE_DAYS) assumptions.push(`Earning rate was last reviewed ${bestRule.lastReviewed}; terms may have changed since.`);
    if (bestRule.terms) assumptions.push(bestRule.terms);
    for (const e of bestRule.exclusions) exclusions.push(`Excludes ${merchantById(e)?.name ?? categoryLabel(e)}.`);
    if (bestRule.kind === "top_category") assumptions.push("Assumes this purchase falls in your highest-spend eligible category for the cycle.");
    if (bestRule.capAmountCents != null && bestSegments.length === 1 && bestRule.kind !== "base") {
      const left = bestRule.capAmountCents - (card.capSpentCents[capKey(bestRule)] ?? 0);
      assumptions.push(`${fmt$(Math.max(0, left))} of the ${fmt$(bestRule.capAmountCents)} per-${bestRule.capPeriod} bonus cap remains before this purchase, based on transactions on file.`);
    }
  }

  const totalValueCents = rewardValueCents + (offer?.valueCents ?? 0);
  const prefMatch =
    (pref.mode === "cash" && card.program.kind === "cash") ||
    (pref.mode === "travel" && card.program.kind !== "cash") ||
    (pref.mode === "program" && !!pref.programId && pref.programId === card.program.id);
  const score = totalValueCents * (prefMatch ? 1 + pref.boostPct / 100 : 1);

  return {
    cardId: card.id, cardName: card.name, issuerName: card.issuerName,
    programId: card.program.id, programName: card.program.name, programKind: card.program.kind, unitLabel: card.program.unitLabel, cpp: card.cpp,
    points: bestPoints, rewardValueCents, offerValueCents: offer?.valueCents ?? 0, totalValueCents,
    effectiveRatePct: p.amountCents > 0 ? (totalValueCents / p.amountCents) * 100 : 0,
    appliedRuleKey: bestRule?.key ?? null,
    appliedRuleLabel: bestRule ? ruleLabel(bestRule, bestCats, p) : "no earning rule on file",
    segments: bestSegments, offer, pendingOffers, unresolved, assumptions, exclusions,
    dataQuality: bestRule?.verification ?? "unverified",
    score, preferenceBoosted: prefMatch,
  };
}

export function recommend(cards: EngineCard[], p: Purchase, offers: EngineOffer[], pref: Preference): Recommendation {
  const ranked = cards.filter((c) => c.active).map((c) => evaluateCard(c, p, offers, pref))
    .sort((a, b) => b.score - a.score || b.totalValueCents - a.totalValueCents || a.cardName.localeCompare(b.cardName));
  const best = ranked[0] ?? null;
  const assumptions = [
    "Values are estimates: points × your cents-per-point valuation. Cash back is counted at face value.",
    "The purchase is assumed to code in the category shown; merchants are sometimes coded differently by card networks.",
    "Card rewards and one activated offer per card are added together; an offer is never counted on more than one card.",
  ];
  const where = p.merchantName ?? merchantById(p.merchantId)?.name ?? categoryLabel(p.category).toLowerCase();
  let summary: string;
  if (!best) summary = "Add an active card to your wallet to get a recommendation.";
  else {
    const seg = best.segments[0];
    const earn = best.programKind === "cash" ? `${seg?.multiplier ?? 0}% cash back` : `${seg?.multiplier ?? 0}x ${best.programName} ${best.unitLabel} (valued at ${best.cpp}¢ each)`;
    summary = `Use ${best.cardName} for ${fmt$(p.amountCents)} at ${where}: about ${fmt$(best.totalValueCents)} back (${best.effectiveRatePct.toFixed(1)}%). It earns ${earn} on ${best.appliedRuleLabel}.`;
    if (best.segments.length > 1) summary += ` Part of this purchase is over the bonus cap and earns the base rate.`;
    if (best.offer) summary += ` Includes your activated ${best.offer.merchantName} offer (${best.offer.description}), worth ${fmt$(best.offer.valueCents)}.`;
    const byValue = [...ranked].sort((a, b) => b.totalValueCents - a.totalValueCents)[0];
    if (byValue.cardId !== best.cardId) summary += ` ${byValue.cardName} has a slightly higher raw value (${fmt$(byValue.totalValueCents)}), but ${best.cardName} ranks first because of your reward preference.`;
    const runner = ranked[1];
    if (runner) summary += ` Next best: ${runner.cardName} at ${fmt$(runner.totalValueCents)}.`;
  }
  return { purchase: p, best, ranked, summary, assumptions };
}

/* ------------------------- spend-profile projections ------------------------- */

export interface AnnualProjection {
  rewardsValueCents: number;
  byCategory: { category: string; annualSpendCents: number; multiplier: number; valueCents: number; ruleKey: string | null }[];
  notes: string[];
}

const periodsPerYear = { month: 12, quarter: 4, year: 1 } as const;

/**
 * Projects a year of rewards for one card from a monthly spending profile.
 * Conservative by design: unresolved rotating/choice slots earn the base rate, and caps are applied per year.
 */
export function projectAnnual(card: Pick<EngineCard, "rules" | "selections" | "activations" | "cpp">, monthlySpend: Record<string, number>, date: string): AnnualProjection {
  const notes: string[] = [];
  const base = card.rules.filter((r) => r.kind === "base" && resolveRule(r, card, date).state === "ok").sort((a, b) => b.multiplier - a.multiplier)[0];
  const baseMult = base?.multiplier ?? 0;
  const capLeft = new Map<string, number>();
  const byCategory: AnnualProjection["byCategory"] = [];
  let skippedUnresolved = false;

  const entries = Object.entries(monthlySpend).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  for (const [category, monthly] of entries) {
    const annualCents = Math.round(monthly * 12 * 100);
    const p: Purchase = { amountCents: annualCents, category, date };
    let best: { rule: EarningRule; points: number; capped: number } | null = null;
    for (const rule of card.rules) {
      if (rule.kind === "base" || rule.channel === "issuer_portal" || rule.merchants.length > 0 && rule.categories.length === 0) continue;
      const res = resolveRule(rule, card, date);
      if (res.state === "unresolved") { skippedUnresolved = true; continue; }
      if (res.state !== "ok" || !matches(rule, res.categories, p)) continue;
      let capped = annualCents;
      if (rule.capAmountCents != null) {
        const k = capKey(rule);
        if (!capLeft.has(k)) capLeft.set(k, rule.capAmountCents * periodsPerYear[rule.capPeriod ?? "year"]);
        capped = Math.min(annualCents, capLeft.get(k)!);
      }
      const points = (capped / 100) * rule.multiplier + ((annualCents - capped) / 100) * baseMult;
      if (!best || points > best.points) best = { rule, points, capped };
    }
    const basePoints = (annualCents / 100) * baseMult;
    if (best && best.points > basePoints) {
      if (best.rule.capAmountCents != null) capLeft.set(capKey(best.rule), capLeft.get(capKey(best.rule))! - best.capped);
      byCategory.push({ category, annualSpendCents: annualCents, multiplier: best.points / (annualCents / 100), valueCents: best.points * card.cpp, ruleKey: best.rule.key });
    } else {
      byCategory.push({ category, annualSpendCents: annualCents, multiplier: baseMult, valueCents: basePoints * card.cpp, ruleKey: base?.key ?? null });
    }
  }
  if (skippedUnresolved) notes.push("Rotating or choose-your-category bonuses are not included because the category is not known; actual value may be higher.");
  notes.push("Portal-only and merchant-specific rates are not included in projections.");
  return { rewardsValueCents: byCategory.reduce((s, x) => s + x.valueCents, 0), byCategory, notes };
}
