import { describe, expect, it } from "vitest";
import { isAnnualFee, mapSnapshots, mapTransaction, plaidAllowedFor, plaidCategory } from "@/integrations/plaid";

describe("Plaid mapping", () => {
  const txn = (o: Record<string, unknown>) => ({ transaction_id: "t1", account_id: "a1", amount: 12.34, date: "2026-12-01", pending: false, name: "SQ *COFFEE", merchant_name: null, personal_finance_category: { primary: "FOOD_AND_DRINK", detailed: "FOOD_AND_DRINK_COFFEE" }, ...o });

  it("maps purchases with Plaid's categories and known merchants", () => {
    expect(mapTransaction(txn({}))).toMatchObject({ externalId: "t1", accountExternalId: "a1", amountCents: 1234, category: "dining", merchantId: null, postedOn: "2026-12-01" });
    expect(mapTransaction(txn({ merchant_name: "Whole Foods Market", personal_finance_category: { primary: "GENERAL_MERCHANDISE", detailed: "GENERAL_MERCHANDISE_OTHER" } }))).toMatchObject({ merchantId: "whole_foods", category: "groceries" });
    expect(mapTransaction(txn({ amount: -20 }))!.amountCents).toBe(-2000); // refunds stay negative
  });

  it("skips pending transactions, card payments, and transfers", () => {
    expect(mapTransaction(txn({ pending: true }))).toBeNull();
    expect(mapTransaction(txn({ personal_finance_category: { primary: "LOAN_PAYMENTS", detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" } }))).toBeNull();
    expect(mapTransaction(txn({ personal_finance_category: { primary: "TRANSFER_IN", detailed: "TRANSFER_IN_DEPOSIT" } }))).toBeNull();
  });

  it("maps detailed categories most-specific first", () => {
    expect(plaidCategory("FOOD_AND_DRINK_GROCERIES", null)).toBe("groceries");
    expect(plaidCategory("TRAVEL_FLIGHTS", null)).toBe("flights");
    expect(plaidCategory("TRANSPORTATION_TAXIS_AND_RIDE_SHARES", null)).toBe("rideshare");
    expect(plaidCategory("RENT_AND_UTILITIES_TELEPHONE", null)).toBe("utilities");
    expect(plaidCategory("SOMETHING_NEW", null)).toBe("other");
  });

  it("builds snapshots for credit accounts only", () => {
    const accounts = [
      { account_id: "c1", name: "Card", type: "credit", balances: { current: 410.5, limit: 2000 } },
      { account_id: "d1", name: "Checking", type: "depository", balances: { current: 900, limit: null } },
    ];
    const snaps = mapSnapshots(accounts, [{ account_id: "c1", last_statement_balance: 300, minimum_payment_amount: 35, next_payment_due_date: "2027-01-10" }]);
    expect(snaps).toEqual([{ externalId: "c1", creditLimitCents: 200000, balanceCents: 41050, statementBalanceCents: 30000, minimumPaymentCents: 3500, dueDate: "2027-01-10", autopay: "unknown", rewardBalance: null }]);
  });

  it("recognizes the card's annual fee charge and nothing else", () => {
    const t = (name: string, amount = 95, pending = false) => ({ name, merchant_name: null, amount, pending });
    expect(isAnnualFee(t("ANNUAL MEMBERSHIP FEE"))).toBe(true);
    expect(isAnnualFee(t("Annual Fee"))).toBe(true);
    expect(isAnnualFee(t("ANNUAL FEE", 95, true))).toBe(false);
    expect(isAnnualFee(t("ANNUAL FEE REFUND", -95))).toBe(false);
    expect(isAnnualFee(t("FOREIGN TRANSACTION FEE", 3))).toBe(false);
    expect(isAnnualFee(t("LATE FEE", 40))).toBe(false);
    expect(isAnnualFee(t("Costco Annual Membership", 65))).toBe(false);
  });

  it("allows only listed emails", () => {
    process.env.PLAID_ALLOWED_EMAILS = " Owner@Example.test ,other@example.test";
    try {
      expect(plaidAllowedFor("owner@example.test")).toBe(true);
      expect(plaidAllowedFor("stranger@example.test")).toBe(false);
      delete process.env.PLAID_ALLOWED_EMAILS;
      expect(plaidAllowedFor("owner@example.test")).toBe(false);
    } finally { delete process.env.PLAID_ALLOWED_EMAILS; }
  });
});
