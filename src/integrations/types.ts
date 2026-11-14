/**
 * Service boundary for financial-data integrations. Application code talks only to these interfaces;
 * a provider adapter is the only place that knows a vendor's API.
 *
 * Rules every adapter must follow:
 *  - Access is delegated by the provider's own consent flow (OAuth / hosted link). Adapters never see,
 *    collect, or store bank usernames, passwords, or MFA codes.
 *  - Adapters never receive or return full card numbers; `mask` is the last 4 digits at most.
 *  - Anything not explicitly supported is absent from `capabilities`; the app will not offer it.
 */
export type Scope = "accounts" | "balances" | "transactions" | "rewards" | "offers_read" | "offers_activate";

export const SCOPE_LABELS: Record<Scope, { label: string; detail: string }> = {
  accounts: { label: "Account list", detail: "Card names and last 4 digits, to match accounts to cards in your wallet." },
  balances: { label: "Balances & due dates", detail: "Current and statement balance, credit limit, minimum payment, and due date." },
  transactions: { label: "Transactions", detail: "Date, merchant, category, and amount of posted purchases. Used for analytics, caps, and bonus tracking." },
  rewards: { label: "Reward balances", detail: "Points, miles, or cash-back balance for each card." },
  offers_read: { label: "Card-linked offers", detail: "Merchant offers available on your cards." },
  offers_activate: { label: "Activate offers", detail: "Add an offer to your card when you ask us to. Never done automatically without your action." },
};

export interface ProviderInfo {
  id: string;
  name: string;
  /** sandbox = simulated data, never real accounts. live = real institutions via a reviewed agreement. */
  kind: "sandbox" | "live";
  status: "available" | "awaiting_credentials" | "awaiting_approval";
  statusNote: string;
  capabilities: Scope[];
  description: string;
}

export interface Institution { id: string; name: string; note: string }
export interface DiscoveredAccount { externalId: string; name: string; mask: string | null; suggestedCatalogId: string | null }
export interface AccountSnapshot {
  externalId: string; creditLimitCents: number | null; balanceCents: number | null; statementBalanceCents: number | null; minimumPaymentCents: number | null;
  dueDate: string | null; autopay: "unknown" | "off" | "minimum" | "statement" | "full"; rewardBalance: number | null;
}
export interface ProviderTransaction { externalId: string; accountExternalId: string; postedOn: string; merchant: string; merchantId: string | null; category: string; amountCents: number }
export interface ProviderOffer {
  externalId: string; accountExternalId: string; merchant: string; rewardKind: "percent" | "fixed_cash" | "fixed_points" | "points_per_dollar"; rewardValue: number;
  maxRewardCents: number | null; minSpendCents: number | null; expiresOn: string | null; terms: string | null; activated: boolean;
}

export type ProviderErrorCode = "TRANSIENT" | "RATE_LIMITED" | "INSTITUTION_DOWN" | "REAUTH_REQUIRED" | "NOT_CONFIGURED" | "UNSUPPORTED";

export class ProviderError extends Error {
  constructor(public code: ProviderErrorCode, message: string) { super(message); }
  /** Whether an automatic retry with backoff could succeed without the user doing anything. */
  get retryable() { return this.code === "TRANSIENT" || this.code === "RATE_LIMITED" || this.code === "INSTITUTION_DOWN"; }
}

export interface FinancialDataProvider {
  info: ProviderInfo;
  institutions(): Promise<Institution[]>;
  /** Complete the provider's consent flow and return an opaque access token for the granted scopes. */
  connect(institutionId: string, scopes: Scope[]): Promise<{ accessToken: string; institutionName: string }>;
  discoverAccounts(token: string): Promise<DiscoveredAccount[]>;
  fetchSnapshots(token: string): Promise<AccountSnapshot[]>;
  fetchTransactions(token: string, since: string): Promise<ProviderTransaction[]>;
  fetchOffers?(token: string): Promise<ProviderOffer[]>;
  activateOffer?(token: string, externalOfferId: string): Promise<void>;
  /** Revoke access at the provider. Must be safe to call more than once. */
  revoke(token: string): Promise<void>;
}
