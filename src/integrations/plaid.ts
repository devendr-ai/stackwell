/**
 * Plaid adapter. Talks to Plaid's REST API with fetch; no SDK.
 *
 * Flow: the server creates a link token, the browser opens Plaid Link (Plaid's own consent and bank-login
 * screens), Link returns a one-time public token, and the server exchanges it for an access token. Stackwell
 * never sees bank usernames, passwords, or full card numbers.
 *
 * Data used: /liabilities/get (balances, limit, statement balance, minimum payment, due date) and
 * /transactions/sync (cursor-based). Plaid does not provide reward balances, card-linked offers, or autopay status.
 *
 * Access is limited to emails in PLAID_ALLOWED_EMAILS, because every linked bank counts against the Plaid
 * account owner's quota and bill.
 */
import { findMerchant } from "@/domain/merchants";
import { ProviderError, type AccountSnapshot, type DiscoveredAccount, type FinancialDataProvider, type ProviderErrorCode, type ProviderTransaction, type Scope } from "./types";

const config = () => {
  const clientId = process.env.PLAID_CLIENT_ID?.trim();
  const secret = process.env.PLAID_SECRET?.trim();
  if (!clientId || !secret) return null;
  const env = process.env.PLAID_ENV === "production" ? "production" : "sandbox";
  return { clientId, secret, env, base: `https://${env}.plaid.com` };
};

export const plaidEnv = () => config()?.env ?? null;

/** Only these accounts may link banks through Plaid. Unset means nobody. */
export function plaidAllowedFor(email: string): boolean {
  const list = (process.env.PLAID_ALLOWED_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

const CODE_MAP: Record<string, ProviderErrorCode> = {
  ITEM_LOGIN_REQUIRED: "REAUTH_REQUIRED", ACCESS_NOT_GRANTED: "REAUTH_REQUIRED", ITEM_NOT_FOUND: "REAUTH_REQUIRED", INVALID_ACCESS_TOKEN: "REAUTH_REQUIRED",
  ITEM_LOCKED: "REAUTH_REQUIRED", USER_PERMISSION_REVOKED: "REAUTH_REQUIRED", ITEM_CONCURRENTLY_DELETED: "REAUTH_REQUIRED",
  INSTITUTION_DOWN: "INSTITUTION_DOWN", INSTITUTION_NOT_RESPONDING: "INSTITUTION_DOWN", INSTITUTION_NOT_AVAILABLE: "INSTITUTION_DOWN",
  PRODUCT_NOT_READY: "TRANSIENT", INTERNAL_SERVER_ERROR: "TRANSIENT", PLANNED_MAINTENANCE: "TRANSIENT",
  INVALID_API_KEYS: "NOT_CONFIGURED", UNAUTHORIZED_ENVIRONMENT: "NOT_CONFIGURED", INVALID_PRODUCT: "NOT_CONFIGURED",
};

export class PlaidApiError extends ProviderError {
  constructor(public plaidCode: string, code: ProviderErrorCode, message: string) { super(code, message); }
}

export async function plaidPost<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const cfg = config();
  if (!cfg) throw new ProviderError("NOT_CONFIGURED", "Plaid is not configured in this deployment.");
  let res: Response;
  try {
    res = await fetch(`${cfg.base}${path}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({ client_id: cfg.clientId, secret: cfg.secret, ...body }),
    });
  } catch {
    throw new ProviderError("TRANSIENT", "Could not reach Plaid. Retrying usually works.");
  }
  const json = (await res.json().catch(() => ({}))) as T & { error_code?: string; error_type?: string; display_message?: string | null; error_message?: string };
  if (res.ok) return json;
  const plaidCode = json.error_code ?? `HTTP_${res.status}`;
  const code: ProviderErrorCode = json.error_type === "RATE_LIMIT_EXCEEDED" ? "RATE_LIMITED" : CODE_MAP[plaidCode] ?? (res.status >= 500 ? "TRANSIENT" : "UNSUPPORTED");
  throw new PlaidApiError(plaidCode, code, `${json.display_message || json.error_message || "Plaid request failed"} (${plaidCode})`);
}

/* ------------------------------ categories ------------------------------ */

/** Plaid personal_finance_category.detailed -> Stackwell category. Checked most specific first. */
const PFC: [string, string][] = [
  ["FOOD_AND_DRINK_GROCERIES", "groceries"], ["FOOD_AND_DRINK", "dining"],
  ["TRANSPORTATION_GAS", "gas"], ["TRANSPORTATION_TAXIS_AND_RIDE_SHARES", "rideshare"], ["TRANSPORTATION", "transit"],
  ["TRAVEL_FLIGHTS", "flights"], ["TRAVEL_LODGING", "hotels"], ["TRAVEL_RENTAL_CARS", "car_rental"], ["TRAVEL", "travel"],
  ["ENTERTAINMENT_TV_AND_MOVIES", "streaming"], ["ENTERTAINMENT", "entertainment"],
  ["MEDICAL_PHARMACIES_AND_SUPPLEMENTS", "drugstores"],
  ["GENERAL_MERCHANDISE_ONLINE_MARKETPLACES", "online_shopping"], ["GENERAL_MERCHANDISE_SUPERSTORES", "superstores"],
  ["GENERAL_MERCHANDISE_DEPARTMENT_STORES", "department_stores"], ["GENERAL_MERCHANDISE_OFFICE_SUPPLIES", "office_supplies"],
  ["HOME_IMPROVEMENT", "home_improvement"],
  ["RENT_AND_UTILITIES_RENT", "rent"], ["RENT_AND_UTILITIES", "utilities"],
  ["PERSONAL_CARE_GYMS_AND_FITNESS_CENTERS", "fitness"], ["GENERAL_SERVICES_POSTAGE_AND_SHIPPING", "shipping"],
];

/** Card payments and transfers are not purchases. */
const SKIP_PRIMARY = new Set(["LOAN_PAYMENTS", "TRANSFER_IN", "TRANSFER_OUT", "BANK_FEES"]);

export function plaidCategory(detailed: string | null | undefined, merchantCategory: string | null): string {
  if (merchantCategory) return merchantCategory; // a known merchant's category beats Plaid's guess
  const d = detailed ?? "";
  return PFC.find(([prefix]) => d.startsWith(prefix))?.[1] ?? "other";
}

interface PlaidTxn {
  transaction_id: string; account_id: string; amount: number; date: string; pending: boolean; name: string; merchant_name?: string | null;
  personal_finance_category?: { primary: string; detailed: string } | null;
}

/** The card's own annual fee posting (not foreign transaction, late, or interest charges). */
export function isAnnualFee(t: Pick<PlaidTxn, "name" | "merchant_name" | "amount" | "pending">): boolean {
  const text = `${t.name ?? ""} ${t.merchant_name ?? ""}`;
  return !t.pending && t.amount > 0 && /annual\s+(membership\s+|card\s+)?fee|membership\s+fee/i.test(text) && !/foreign|late|interest|return|refund|reversal|credit/i.test(text);
}

export function mapTransaction(t: PlaidTxn): ProviderTransaction | null {
  if (t.pending || SKIP_PRIMARY.has(t.personal_finance_category?.primary ?? "")) return null;
  const merchant = (t.merchant_name || t.name || "Unknown merchant").slice(0, 80);
  const known = findMerchant(merchant);
  return {
    externalId: t.transaction_id, accountExternalId: t.account_id, postedOn: t.date, merchant, merchantId: known?.id ?? null,
    category: plaidCategory(t.personal_finance_category?.detailed, known?.category ?? null),
    amountCents: Math.round(t.amount * 100), // Plaid: positive = money spent on the card, negative = refund or credit
  };
}

/* ------------------------------- accounts ------------------------------- */

interface PlaidAccount { account_id: string; name: string; official_name?: string | null; mask?: string | null; type: string; subtype?: string | null; balances: { current: number | null; limit: number | null } }
interface PlaidCredit { account_id: string | null; last_statement_balance: number | null; minimum_payment_amount: number | null; next_payment_due_date: string | null }

const cents = (n: number | null | undefined) => (n == null ? null : Math.round(n * 100));
const isCard = (a: PlaidAccount) => a.type === "credit";

export function mapSnapshots(accounts: PlaidAccount[], credit: PlaidCredit[]): AccountSnapshot[] {
  return accounts.filter(isCard).map((a) => {
    const c = credit.find((x) => x.account_id === a.account_id);
    return {
      externalId: a.account_id, creditLimitCents: cents(a.balances.limit), balanceCents: cents(a.balances.current),
      statementBalanceCents: cents(c?.last_statement_balance), minimumPaymentCents: cents(c?.minimum_payment_amount), dueDate: c?.next_payment_due_date ?? null,
      autopay: "unknown", rewardBalance: null,
    };
  });
}

/** Errors that mean "this bank does not offer statement details here", not "the sync failed". */
const NO_LIABILITIES = new Set(["PRODUCTS_NOT_SUPPORTED", "NO_LIABILITY_ACCOUNTS", "ADDITIONAL_CONSENT_REQUIRED", "PRODUCT_NOT_ENABLED", "INVALID_PRODUCT"]);

/* ------------------------------- provider ------------------------------- */

export interface TransactionPage { added: ProviderTransaction[]; modified: ProviderTransaction[]; removed: string[]; cursor: string; annualFees: { accountExternalId: string; date: string }[] }

export const plaidProvider: FinancialDataProvider & {
  linkToken(clientUserId: string, scopes: Scope[], updateAccessToken?: string): Promise<string>;
  exchange(publicToken: string): Promise<{ accessToken: string; institutionId: string; institutionName: string }>;
  syncTransactions(token: string, cursor: string | null): Promise<TransactionPage>;
} = {
  get info() {
    const cfg = config();
    return {
      id: "plaid",
      name: "Plaid",
      kind: "live" as const,
      status: cfg ? ("available" as const) : ("awaiting_credentials" as const),
      statusNote: cfg
        ? cfg.env === "sandbox" ? "Connected to Plaid Sandbox: test banks only, no real accounts." : "Connected to Plaid. Links real bank accounts."
        : "No Plaid keys configured in this deployment.",
      capabilities: ["accounts" as const, "balances" as const, "transactions" as const],
      description: "Bank-authorized access to your card accounts: balances, limits, statement balance, minimum payment, due date, and transactions. Does not provide reward balances or card-linked offers.",
    };
  },

  async linkToken(clientUserId, scopes, updateAccessToken) {
    const redirect = process.env.PLAID_REDIRECT_URI?.trim();
    const base = { client_name: "Stackwell", country_codes: ["US"], language: "en", user: { client_user_id: clientUserId }, ...(redirect ? { redirect_uri: redirect } : {}) };
    if (updateAccessToken) return (await plaidPost<{ link_token: string }>("/link/token/create", { ...base, access_token: updateAccessToken })).link_token;
    const products = [...(scopes.includes("balances") ? ["liabilities"] : []), ...(scopes.includes("transactions") ? ["transactions"] : [])];
    const body = {
      ...base, products: products.length ? products : ["liabilities"],
      account_filters: { credit: { account_subtypes: ["credit card"] } },
      // Enough history to include last year's annual fee charge, which sets each card's renewal date.
      ...(scopes.includes("transactions") ? { transactions: { days_requested: 400 } } : {}),
    };
    return (await plaidPost<{ link_token: string }>("/link/token/create", body)).link_token;
  },

  async exchange(publicToken) {
    const { access_token } = await plaidPost<{ access_token: string }>("/item/public_token/exchange", { public_token: publicToken });
    const { item } = await plaidPost<{ item: { institution_id: string | null } }>("/item/get", { access_token });
    let institutionName = "Your bank";
    if (item.institution_id) {
      const r = await plaidPost<{ institution: { name: string } }>("/institutions/get_by_id", { institution_id: item.institution_id, country_codes: ["US"] }).catch(() => null);
      if (r) institutionName = r.institution.name;
    }
    return { accessToken: access_token, institutionId: item.institution_id ?? "unknown", institutionName };
  },

  async institutions() { return []; },
  async connect() { throw new ProviderError("UNSUPPORTED", "Plaid connections start in Plaid Link."); },

  async discoverAccounts(token): Promise<DiscoveredAccount[]> {
    const { accounts } = await plaidPost<{ accounts: PlaidAccount[] }>("/accounts/get", { access_token: token });
    return accounts.filter(isCard).map((a) => ({ externalId: a.account_id, name: (a.official_name || a.name).slice(0, 80), mask: a.mask ?? null, suggestedCatalogId: null }));
  },

  async fetchSnapshots(token) {
    try {
      const r = await plaidPost<{ accounts: PlaidAccount[]; liabilities: { credit: PlaidCredit[] | null } }>("/liabilities/get", { access_token: token });
      return mapSnapshots(r.accounts, r.liabilities.credit ?? []);
    } catch (e) {
      if (!(e instanceof PlaidApiError) || !NO_LIABILITIES.has(e.plaidCode)) throw e;
      const r = await plaidPost<{ accounts: PlaidAccount[] }>("/accounts/get", { access_token: token });
      return mapSnapshots(r.accounts, []);
    }
  },

  async fetchTransactions() { throw new ProviderError("UNSUPPORTED", "Plaid uses cursor-based transaction sync."); },

  /** Pages through /transactions/sync from `cursor`. Restarts once from the same cursor if Plaid's data changes mid-pagination. */
  async syncTransactions(token, cursor) {
    for (let attempt = 0; ; attempt++) {
      const page: TransactionPage = { added: [], modified: [], removed: [], cursor: cursor ?? "", annualFees: [] };
      let next = cursor;
      try {
        for (let i = 0; i < 50; i++) {
          const r = await plaidPost<{ added: PlaidTxn[]; modified: PlaidTxn[]; removed: { transaction_id: string }[]; next_cursor: string; has_more: boolean }>(
            "/transactions/sync", { access_token: token, count: 500, ...(next ? { cursor: next } : {}) });
          page.added.push(...r.added.map(mapTransaction).filter((t): t is ProviderTransaction => !!t));
          page.annualFees.push(...r.added.filter(isAnnualFee).map((t) => ({ accountExternalId: t.account_id, date: t.date })));
          page.modified.push(...r.modified.map(mapTransaction).filter((t): t is ProviderTransaction => !!t));
          page.removed.push(...r.removed.map((x) => x.transaction_id), ...r.modified.filter((t) => !mapTransaction(t)).map((t) => t.transaction_id));
          next = r.next_cursor;
          if (!r.has_more) break;
        }
        page.cursor = next ?? "";
        return page;
      } catch (e) {
        if (attempt === 0 && e instanceof PlaidApiError && e.plaidCode === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION") continue;
        throw e;
      }
    }
  },

  async revoke(token) {
    try { await plaidPost("/item/remove", { access_token: token }); } catch (e) {
      if (e instanceof PlaidApiError && e.code === "REAUTH_REQUIRED") return; // already gone at Plaid
      throw e;
    }
  },
};
