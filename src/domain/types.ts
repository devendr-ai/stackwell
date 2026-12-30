/** Normalized, source-independent catalog model. Every adapter maps into this shape. */

export type Verification = "verified" | "community" | "unverified" | "flagged" | "expired";

export interface Provenance {
  sourceId: string;
  sourceUrl?: string | null;
  /** ISO date the terms were last confirmed against a primary source. Null = never reviewed. */
  lastReviewed?: string | null;
  verification: Verification;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
}

export type RuleKind = "base" | "category" | "rotating" | "choice" | "top_category";

export interface EarningRule extends Provenance {
  /** Stable within a card across versions. */
  key: string;
  kind: RuleKind;
  /** Points/miles per dollar, or percent for cash programs. */
  multiplier: number;
  /** Categories that all earn. Empty for choice/top_category rules and for unresolved rotating rules. */
  categories: string[];
  /** Merchant ids (see domain/merchants) that earn regardless of category. */
  merchants: string[];
  /** Menu for choice / top_category rules. A menu is not a list of categories that all earn. */
  choiceOptions: string[];
  selectCount: number;
  channel: "any" | "issuer_portal";
  capAmountCents?: number | null;
  capPeriod?: "month" | "quarter" | "year" | null;
  /** Rules sharing a capGroup draw down one combined cap. */
  capGroup?: string | null;
  requiresActivation: boolean;
  /** Cycle the listed categories are valid for, e.g. "2026-Q4". */
  cycle?: string | null;
  /** Rotating rules: categories per quarter ("2027-Q1") from the issuer's calendar. */
  calendar?: Record<string, { title?: string; categories: string[]; merchants?: string[]; exclusions?: string[] }> | null;
  terms?: string | null;
  exclusions: string[];
}

export type BenefitPeriodUnit = "month" | "quarter" | "half" | "year";

export interface Benefit extends Provenance {
  key: string;
  name: string;
  description?: string | null;
  type: string;
  category: string;
  /** Monetary face value per period. Null for non-monetary perks (lounge access, status). */
  amountCents?: number | null;
  periodUnit?: BenefitPeriodUnit | null;
  periodCount: number;
  anchor?: "calendar" | "anniversary" | null;
  isOneTime: boolean;
  requiresEnrollment: boolean;
  eligibility?: string | null;
  terms?: string | null;
}

export interface WelcomeOffer extends Provenance {
  description: string;
  bonusAmount: number;
  bonusUnit: "points" | "miles" | "cash";
  spendRequiredCents?: number | null;
  windowMonths?: number | null;
  expiresOn?: string | null;
}

export interface NormalizedCard extends Provenance {
  id: string;
  issuerId: string;
  issuerName: string;
  programId: string;
  name: string;
  network: string;
  variant: "personal" | "business";
  /** Null when the source did not state the fee. Never shown as "no annual fee". */
  annualFeeCents: number | null;
  feeWaivedFirstYear: boolean;
  foreignTxFee?: boolean | null;
  status: "active" | "discontinued" | "invite_only";
  rules: EarningRule[];
  benefits: Benefit[];
  welcomeOffers: WelcomeOffer[];
}

export interface Program {
  id: string;
  name: string;
  kind: "cash" | "transferable" | "airline" | "hotel" | "other";
  unitLabel: string;
  /** Default estimated value in cents per point. An opinion, user-adjustable. */
  defaultCpp: number;
}
