/**
 * Plaid adapter — NOT IMPLEMENTED. This file exists to pin down the mapping and to show the provider in the
 * UI with an honest status. It makes no network calls. See docs/INTEGRATIONS.md for what is needed to finish it:
 * a Plaid production agreement, approval for Liabilities + Transactions, and a review of Plaid's end-user data terms.
 *
 * Planned mapping (to implement once access is approved):
 *   connect            -> Plaid Link (hosted consent) -> /item/public_token/exchange
 *   discoverAccounts   -> /accounts/get  (type=credit; `mask` only)
 *   fetchSnapshots     -> /liabilities/get (last_statement_balance, minimum_payment_amount, next_payment_due_date) + balances.limit/current
 *   fetchTransactions  -> /transactions/sync (cursor-based)
 *   revoke             -> /item/remove
 * Not available from Plaid: reward balances, card-linked offers, autopay status.
 */
import { ProviderError, type FinancialDataProvider } from "./types";

const configured = () => !!process.env.PLAID_CLIENT_ID && !!process.env.PLAID_SECRET;
const notReady = () => new ProviderError("NOT_CONFIGURED", "The Plaid integration is not enabled in this deployment.");

export const plaidProvider: FinancialDataProvider = {
  get info() {
    return {
      id: "plaid",
      name: "Plaid",
      kind: "live" as const,
      status: configured() ? ("awaiting_approval" as const) : ("awaiting_credentials" as const),
      statusNote: configured()
        ? "Credentials are present, but the adapter is intentionally not implemented until production access and data-use terms are approved."
        : "No credentials configured. Requires a Plaid agreement with Liabilities and Transactions access.",
      capabilities: ["accounts" as const, "balances" as const, "transactions" as const],
      description: "Bank-authorized account data for most large U.S. issuers. Covers balances, limits, statement and due dates, and transactions. Does not provide reward balances or card-linked offers.",
    };
  },
  async institutions() { return []; },
  async connect() { throw notReady(); },
  async discoverAccounts() { throw notReady(); },
  async fetchSnapshots() { throw notReady(); },
  async fetchTransactions() { throw notReady(); },
  async revoke() { /* nothing to revoke: no tokens can exist for an unimplemented adapter */ },
};
