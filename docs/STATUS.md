# Status

As of 2026-11-14.

## Live

- Email + password accounts, sessions, rate limiting, password change, sign out everywhere
- Wallet: add from catalog, custom cards, edit, active/inactive, remove; manual balances, limits, due dates, autopay, reward balances, and transactions
- Consolidated wallet view with data source and last-updated time on every card
- Best-card recommendations by merchant, category, and amount; caps from transactions; rotating, choice, and top-category handling; portal-only rates; offers; preferences; plain-language explanation with assumptions and exclusions
- Quick-check page and bookmarklet for use while shopping (sends hostname only)
- Offers: manual add, search, filters, favorites, per-offer reminders, activated / used / expired states
- Benefits: per-period remaining value, enrollment gating, anniversary periods from open date, custom benefits, usage history, hide
- Welcome bonus and spending threshold trackers with pace and deadline
- Analytics for 30 days, 90 days, year to date, and 12 months, with the calculation explained
- Card discovery from a spending profile, and side-by-side comparison; no affiliate links, with disclosure
- Notifications: in-app inbox, category and lead-time preferences, digest frequency
- Background jobs: scheduled sync, reminder scans, email delivery, cleanup; idempotent, retried with backoff, dead-lettered, visible in the admin
- Catalog admin: source list with license status, import to review queue, diff and conflict review, card editor, version history
- Data export (JSON) and account deletion; activity log
- Health endpoint; CI workflow
- ⌘K "which card?" bar (any page; read-only server action `quickBestCard`)
- Missed rewards page (`/missed-rewards`, `domain/insights.ts`): each purchase re-priced on the card used vs. every card held that day, with a hover breakdown. Card fees and interest are set aside; refunds and reversals are netted against the matching purchase (same card and merchant, within 120 days); bookings in a card's own travel portal are priced at the portal rate and not compared. Card rewards only; offers and caps are not counted. Shown only with 5+ purchases
- iPhone app (`mobile/`, Expo): PKCE sign-in via `/mobile/connect`, app tokens (`swm_`), `/api/mobile/*` endpoints, in-app bank sign-in with the shared offer reader. Built with EAS; not yet on TestFlight
- Offer tracking (`domain/offer-track.ts`): progress from purchases at the merchant since the offer was added; offer credits in card activity matched to offers (by name, else by expected amount) and marked used; "Saved with offers", offer value, ending-soon tiles
- Card value & renewals (`/card-value`, `domain/card-value.ts`): last-12-month credits + offer savings + rewards above a no-fee 2% card vs. annual fee; keep / close / review with retention and product-change suggestions; renewal reminders include the numbers
- Discover: spending auto-filled from the last 90 days; public welcome bonuses (`catalog/data/welcome-offers.json`, read from issuer pages, dated); first-year vs. every-year ranking; application-rule guidance (Chase 5/24, Sapphire overlap, Amex once per card, Citi 48 months)
- Rotating 5% categories (`domain/rotating.ts`): Discover refreshed daily from Discover's public feed; Chase from `catalog/data/rotating.json`; activation per quarter with reminders; Citi Custom Cash top category inferred from that card's spending
- Home tabs (Overview · Insights · Transactions · Recurring · Accounts). Transactions: search, filters, rewards and rate per purchase, better-card hints, refunds/fees/payments labeled. Weekly insights card (earned, missed, spent, wrong-card days). Insights by week/month/quarter/year with category and store breakdown. Recurring charges detected from purchases (`domain/recurring.ts`) with next-charge estimates and best card. Sync all banks
- Card offers from banks via the read-only Stackwell Offer Sync browser extension, with per-card sync status and a weekly refresh reminder (see INTEGRATIONS.md). Not yet tried on live issuer pages
- Dashboard hero with year-to-date rewards, monthly sparkline, capture and credits-used rings; wallet card stack; offer logo tiles; phone tab bar; dark mode follows the system setting

## Simulated or sample (labeled in the UI)

- **Card catalog**: 22 cards; 21 checked against issuer product pages on 2026-11-15 by an automated review, not against full cardmember agreements
- **Account sync, offer retrieval, offer activation**: sandbox provider only
- **Email**: written to a local outbox unless SMTP is configured

## Not implemented / waiting on something

| Item | Waiting on |
| --- | --- |
| Real account sync via Plaid | Live for the owner accounts in `PLAID_ALLOWED_EMAILS`. Opening it to all users needs Plaid full production approval and a paid plan |
| Reward balance sync | Confirming real coverage with MX or Akoya under contract |
| Automatic issuer offer retrieval or activation | No authorized channel exists today (see INTEGRATIONS.md) |
| Importing fuermosi777/rewards | A license or written permission from its owner |
| Fully verified catalog | A human check of the automated review, against cardmember agreements, and a routine to repeat it |
| Real email delivery, email verification, password reset | Mail provider, sending domain, deliverability setup |
| Browser extension | Follow-on build (below) |
| Location-based recommendations | A places data source and a mobile or extension client |
| Privacy policy and terms of service | Legal review |

## Not verified

- SMTP transport against a real mail server
- `pg` driver path against a real Postgres server (tests and development run on PGlite, which is the same dialect but a different driver)
- The fuermosi adapter's network fetch against the live repository (the mapping is tested with a local fixture; the fetch is gated off)
- Load, concurrency across multiple worker processes, and a formal accessibility audit

## Prioritized next steps

1. **Catalog rights and accuracy.** Ask the fuermosi777/rewards owner for a license. In parallel, verify the 22 sample cards against issuer terms. Recommendations are only as good as this data.
2. **Pick an aggregator and start the agreement.** Plaid is the fastest path to balances, due dates, and transactions. Ask MX and Akoya for rewards coverage by issuer before committing.
3. **Legal.** Privacy policy, terms of service, and a review of provider data-use terms. Choose a license for this repository.
4. **Production hardening.** Managed Postgres with TLS and encryption at rest; run the test suite against it; secret manager; error reporting; separate worker; backups.
5. **Email.** Provider, domain authentication, verification and password reset flows, unsubscribe.
6. **Browser extension.** Manifest V3 extension that reads only the active tab's hostname on click (`activeTab`), calls the existing quick-check route, and needs no broad host permissions. Requires a store listing and a published privacy policy.
7. **Product depth.** Larger merchant directory with category codes, cap-aware historical analytics, catalog-change notifications for held cards, two-factor authentication, passkeys.
