/**
 * Is a card earning its annual fee? Compares what it gave back over the last 12 months with the fee:
 *   credits    statement credits for card benefits (from card activity, or what the user recorded)
 *   offers     card-linked offer credits
 *   rewards    rewards earned above what a no-fee 2% card would have earned on the same spending
 */
export const BASELINE_PCT = 2;

const BENEFIT_CREDIT = /\b(credit|uber cash|cash credit|reimbursement)\b/i;
const NOT_BENEFIT = /\b(offer|payment|autopay|thank you|refund|return|reversal|adjustment|interest|dispute|courtesy)\b/i;
/** A statement credit that pays out a card benefit (e.g. "PLATINUM LODGING CREDIT", "UBER CASH", "DIGITAL ENTERTAINMENT CREDIT"). */
export const isBenefitCredit = (merchant: string, amountCents: number) => amountCents < 0 && BENEFIT_CREDIT.test(merchant) && !NOT_BENEFIT.test(merchant);

export interface ValueInput { feeCents: number; spendCents: number; earnedCents: number; creditsDetectedCents: number; creditsRecordedCents: number; offerSavingsCents: number; daysOfData: number }
export interface CardValue {
  feeCents: number; gotBackCents: number; gapCents: number; netCents: number;
  creditsCents: number; offerSavingsCents: number; extraRewardsCents: number; baselineCents: number;
  verdict: "keep" | "close" | "review" | "no_fee" | "too_early";
}

export function cardValue(i: ValueInput): CardValue {
  const baseline = Math.round((i.spendCents * BASELINE_PCT) / 100);
  const extra = i.earnedCents - baseline;
  // Detected and recorded credits often describe the same benefit, so take the larger rather than adding them.
  const credits = Math.max(i.creditsDetectedCents, i.creditsRecordedCents);
  const gotBack = credits + i.offerSavingsCents + Math.max(0, extra);
  const net = credits + i.offerSavingsCents + extra - i.feeCents;
  const verdict: CardValue["verdict"] = i.feeCents <= 0 ? "no_fee" : i.daysOfData < 45 ? "too_early" : gotBack >= i.feeCents ? "keep" : gotBack >= i.feeCents * 0.75 ? "close" : "review";
  return { feeCents: i.feeCents, gotBackCents: gotBack, gapCents: Math.max(0, i.feeCents - gotBack), netCents: net, creditsCents: credits, offerSavingsCents: i.offerSavingsCents, extraRewardsCents: extra, baselineCents: baseline, verdict };
}

/**
 * Common no-fee (or lower-fee) cards an issuer will usually switch a card to without a new application.
 * Product changes are at the issuer's discretion; the UI says to ask.
 */
export const DOWNGRADES: Record<string, { to: string; name: string; note?: string }[]> = {
  "chase-sapphire-preferred": [{ to: "chase-freedom-unlimited", name: "Chase Freedom Unlimited", note: "Points stay in Ultimate Rewards, but transfers to airlines and hotels need a Sapphire or Ink Preferred card." }],
  "chase-sapphire-reserve": [{ to: "chase-sapphire-preferred", name: "Chase Sapphire Preferred ($95)" }, { to: "chase-freedom-unlimited", name: "Chase Freedom Unlimited", note: "Move or use points first if you want to keep transfer options." }],
  "chase-united-explorer": [{ to: "chase-united-gateway", name: "United Gateway Card" }],
  "capital-one-venture-x": [{ to: "capital-one-venture", name: "Capital One Venture ($95)" }, { to: "capital-one-ventureone", name: "Capital One VentureOne" }],
  "capital-one-venture": [{ to: "capital-one-ventureone", name: "Capital One VentureOne" }],
  "citi-strata-premier": [{ to: "citi-double-cash", name: "Citi Double Cash", note: "ThankYou transfer partners need a Strata card; move or use points first." }],
  "boa-premium-rewards": [{ to: "boa-travel-rewards", name: "Bank of America Travel Rewards" }],
  "boa-premium-rewards-elite": [{ to: "boa-premium-rewards", name: "Bank of America Premium Rewards ($95)" }],
  "wells-fargo-autograph-journey": [{ to: "wells-fargo-autograph", name: "Wells Fargo Autograph" }],
  "amex-gold": [{ to: "amex-green", name: "American Express Green", note: "Amex rarely moves cards to a no-fee card; ask for a retention offer first." }],
};
