# Integrations

No live financial-data integration is enabled. This document records the research (as of 2026-11-14), what each option would cover, and what must happen before any of them connects to a real account. Costs and coverage marked "confirm" come from vendor marketing or were not publicly available.

## The integration layer

`src/integrations/types.ts` defines one interface, `FinancialDataProvider`:

| Capability | Method | Scope the user grants |
| --- | --- | --- |
| Account and card discovery | `discoverAccounts` | `accounts` |
| Balance, limit, due date, autopay | `fetchSnapshots` | `balances` |
| Reward balance | `fetchSnapshots` | `rewards` |
| Transactions | `fetchTransactions` | `transactions` |
| Offer retrieval | `fetchOffers` (optional) | `offers_read` |
| Offer activation | `activateOffer` (optional) | `offers_activate` (off by default) |
| Consent and revocation | `connect`, `revoke` | n/a |

`src/integrations/service.ts` owns everything around it: consent recording, token encryption, idempotent writes, failure states, reconnect, revocation, and audit entries. Scheduled syncs and notifications are jobs (`src/jobs/handlers.ts`).

Rules for any adapter: consent happens on the provider's own screen; no bank credentials or MFA codes ever touch Stackwell; no scraping, credential replay, MFA bypass, or rate-limit evasion; only the last 4 digits of a card.

## Sandbox provider (available)

Simulated institutions that exercise the full lifecycle with no credentials:

| Institution | Behavior |
| --- | --- |
| Harbor Bank | Healthy |
| Tidewater Credit Union | Every other sync fails with a temporary error; the job queue retries with backoff |
| Northgate Bank | Consent expires after the first sync; requires reconnect |
| Summit Card Services | Outage; every sync fails, nothing is written |

All data it produces is stored with `data_source = sandbox` and labeled "Simulated" in the UI.

## Candidates for account data

### Plaid
- **Coverage**: credit card accounts at most large US issuers. Liabilities returns APRs, last statement balance, minimum payment, and next due date; Transactions returns purchase history. Plaid's 2026 product notes claim near-complete fill rates for balance, limit, statement, and payment fields at major issuers (vendor claim).
- **Not provided**: reward balances, card-linked offers, autopay status.
- **Updates**: Liabilities refreshes about once a day; Transactions via cursor sync and webhooks.
- **Consent**: Plaid Link, OAuth with the institution where supported. Items can be removed (`/item/remove`).
- **Cost**: Liabilities is subscription-priced per connected account; exact rates require a sales conversation (confirm).
- **Terms to review**: production access approval, end-user data policy, security questionnaire, restrictions on data resale.
- **Status here**: placeholder adapter with the planned endpoint mapping (`src/integrations/plaid.ts`). Makes no network calls.

### MX
- **Coverage**: aggregation across US institutions, plus a **Rewards API** returning reward balances with unit type (points, miles, dollars) and balance type. This is the most concrete public option for reward balances.
- **Unknown**: which issuers and programs actually return rewards data (confirm in sandbox and with sales).
- **Cost and terms**: enterprise contract (confirm).

### Akoya
- **Coverage**: bank-owned network, 100% OAuth / FDX APIs, no screen scraping. Balances product is described as including credit card rewards details, payment amounts, due dates, and limits.
- **Limits**: only institutions in the Akoya network; commercial agreement required; per-institution data availability varies (confirm).

### Mastercard Open Banking (Finicity)
- **Coverage**: accounts, balances, transactions. No documented rewards endpoint found.
- **Access**: self-serve sandbox; production requires a Mastercard contract.

### Regulatory note
The CFPB's Section 1033 open-banking rule (finalized October 2024) would have required large data providers to offer consumer-permissioned data access starting in 2026. It is **enjoined and under reconsideration**, and compliance dates are not running. Do not plan around it; verify current status with the CFPB before relying on it.

## Candidates for offers

| Option | Finding |
| --- | --- |
| Issuer offer programs (Amex Offers, Chase Offers, and similar) | No public API was found for retrieving or activating a cardholder's offers. Automating an issuer's website or app with a user's login is not acceptable here: it requires storing bank credentials and typically violates issuer terms. |
| Kard | Developer portal with documented API; sandbox by request. Built for card issuers and fintechs that run their own rewards program, so it offers Kard-network offers for enrolled cards, not a view into a user's existing issuer offers. |
| Cardlytics | Publisher and advertiser APIs, enterprise partnership only. Same structural limit as Kard. |

**Conclusion**: automatic retrieval or activation of issuer offers is not available through any reviewed, authorized channel. Stackwell ships a complete manual offer workflow, clearly labeled, and the interface supports offers if an authorized source appears. A card-linked-offer network would add *new* offers (a different product decision with its own disclosure requirements), not automate existing ones.

## Notifications

In-app notifications are live. Email uses a transport interface: `log` (default, writes to `.data/outbox`, labeled as not sent) or SMTP via `SMTP_URL`. Before production: choose a provider, set up SPF/DKIM/DMARC, add unsubscribe handling, and test the SMTP path against the real server.

## Before connecting a real account

1. Sign a provider agreement and complete its security review.
2. Have counsel review the provider's end-user data terms and write Stackwell's privacy policy and terms of service to match.
3. Implement the adapter against the provider's sandbox, including webhook signature verification.
4. Run the existing integration test suite against it (idempotency, failure, reauth, revocation) and add provider-specific cases.
5. Set production secrets in the deployment's secret manager, never in source control.
6. Launch behind an allowlist, watch sync failure rates and the dead-letter queue, then widen.

## Sources

- https://plaid.com/docs/liabilities/
- https://plaid.com/blog/product-updates-july-2026/
- https://docs.mx.com/api-reference/rewards/overview
- https://akoya.com/use-cases-overview
- https://www.getkard.com/developers
- https://platform.cardlytics.com/advertisers/docs/api-overview
- https://www.cozen.com/news-resources/publications/2026/section-1033-compliance-date-open-banking-rule-enjoined-and-under-reconsideration
- https://openbankingtracker.com/guides/section-1033-status
