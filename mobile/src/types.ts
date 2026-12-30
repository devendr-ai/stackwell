export interface Home {
  firstName: string; year: string; earnedYearCents: number; thisMonthCents: number; monthly: number[]; capturePct: number | null;
  weekly: { from: string; to: string; earnedCents: number; missedCents: number; spentCents: number; purchases: number; days: { date: string; spentCents: number; wrongCard: boolean }[] };
  offers: { savedYearCents: number; openOffers: number; offerValueCents: number; endingSoon: number };
  doNext: { total: number; items: DoNextItem[] };
  recent: { id: string; merchant: string; logo: string | null; last4: string | null; card: string; amountCents: number; postedOn: string; ratePct: number | null }[];
  best: { category: string; label: string; card: string | null; image: string | null; ratePct: number | null }[];
}
export interface Suggestion { kind: "merchant" | "category" | "history"; id: string; label: string; sub: string; logo: string | null }
export interface QuickCard { cardId: string; name: string; issuer: string; last4: string | null; image: string | null; rateLabel: string; effectivePct: number; valueCents: number; ruleLabel: string }
export interface Answer { offers: { merchant: string; reward: string; cards: { name: string; added: boolean }[]; expiresOn: string | null }[]; query: string; where: string; merchantName: string | null; basis: string; basisNote: string | null; category: string; guessed: boolean; amountCents: number; cards: QuickCard[] }
export interface CategoryBest { category: string; label: string; ranked: { name: string; last4: string | null; image: string | null; multiplier: number; cash: boolean; cpp: number; ratePct: number; rule: string }[] }
export interface Offer {
  id: string; merchant: string; logo: string | null; reward: string; card: string; state: string; expiresOn: string | null; minSpendCents: number | null;
  reason: string | null; tier: "history" | "brand" | "other"; addUrl: string | null; addedCount: number;
  cards: { name: string; added: boolean; addUrl: string | null }[];
  progress: { spentCents: number; pct: number | null; qualified: boolean; earnedCents: number; purchases: number } | null;
}
export interface Bank { issuer: string; name: string; offersUrl: string; cards: { name: string; last4: string | null; count: number; notAdded: number; syncedAt: string | null; stale: boolean }[] }
export interface Offers { summary: { activeCards: number; openOffers: number; addedOffers: number; offerValueCents: number; savedYearCents: number; savedLifetimeCents: number; endingSoon: number }; banks: Bank[]; offers: Offer[] }
export interface WalletCard { name: string; issuer: string; last4: string | null; image: string | null; balanceCents: number | null; limitCents: number | null; rewardsCents: number | null; points: number | null; unit: string; feeCents: number | null; dueDate: string | null }

export interface CardDetail {
  id: string; name: string; cardName: string; issuer: string; network: string; last4: string | null; image: string | null;
  program: { name: string; kind: string; unit: string }; points: number | null; cpp: number; redemptions: { key: string; label: string; cpp: number; note: string }[];
  last30: { spentCents: number; earnedCents: number };
  fee: { feeCents: number; renewsOn: string | null; daysToRenewal: number | null; firstYearWaived: boolean };
  value: { verdict: string; feeCents: number; gotBackCents: number; gapCents: number; netCents: number; creditsCents: number; offerSavingsCents: number; extraRewardsCents: number; baselineCents: number; spendCents: number; earnedCents: number; from: string } | null;
  verdict: { stamp: string; question: string; answer: string; detail: string; tone: "good" | "warn" | "danger" | "neutral" };
  welcome: { title: string; spentCents: number; requiredCents: number; pct: number; deadline: string; daysLeft: number; state: string; reward: string }[];
  benefits: { key: string; name: string; cadence: string; perYearCents: number; usedCents: number; remainingCents: number | null; daysLeft: number | null; periodLabel: string | null; trackable: boolean }[];
  benefitsSummary: { redeemedCents: number; perYearCents: number };
  rules: { rate: string; target: string; cap: string | null }[];
  balance: { balanceCents: number | null; limitCents: number | null; statementCents: number | null; minimumCents: number | null; dueDate: string | null; autopay: string; openedOn: string | null };
  pay: { name: string; url: string } | null;
}

export interface DoNextItem {
  key: string; kind: "reconnect" | "activate" | "credit" | "bonus" | "renewal" | "offer"; title: string; detail: string; valueCents: number | null; daysLeft: number | null; hideable: boolean;
  action: { label: string; href: string; external: boolean; tab: "offers" | "wallet" | null; query: string | null };
}

export interface Worth { tone: "good" | "warn" | "danger" | "neutral"; answer: string; line: string }
export interface BenefitTracker {
  cards: { cardId: string; name: string; image: string | null; feeCents: number; redeemedCents: number; estValueCents: number; usableCents: number; deadline: string; renewsKnown: boolean; autoTracked: boolean; hasCredits: boolean; worth: Worth }[];
  total: { redeemedCents: number; estValueCents: number; feeCents: number; behindCount: number; feeCards: number; line: string; tone: Worth["tone"] };
}
