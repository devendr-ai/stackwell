# Architecture

## Choices, briefly

| Decision | Choice | Why |
| --- | --- | --- |
| App framework | Next.js 16 (App Router), React 19, TypeScript | One deployable full-stack unit. Server Components read data directly; Server Actions handle every mutation, so there is no separate public API surface to secure. |
| Rendering | Fully dynamic; Cache Components disabled | Every authenticated page is per-user. Static shells would add complexity with no benefit. |
| Database | PostgreSQL via Drizzle ORM | Relational data with real constraints. Development and tests use PGlite (Postgres compiled to WASM, in-process), so the same SQL dialect and migrations run everywhere with no Docker. Production uses `pg` with `DATABASE_URL`. |
| Auth | First-party email + password. scrypt hashes, opaque session tokens stored as SHA-256 hashes, `HttpOnly` `SameSite=Lax` cookies, database-backed rate limits | Small, auditable, no third-party dependency. Swapping in an identity provider or passkeys later only touches `services/accounts.ts` and `lib/session.ts`. |
| Background jobs | A `jobs` table with idempotency keys, conditional-UPDATE claiming, exponential backoff, and a dead-letter state | No extra infrastructure. Works in-process, as a separate worker, or driven by external cron. |
| Integrations | A provider interface (`integrations/types.ts`) with adapters behind it | Product code never knows a vendor's API. A sandbox adapter exercises the whole lifecycle today. |
| Catalog | A source adapter interface plus a review queue and versioned publishing | The product is not coupled to any one data source, and nothing reaches users without review. |
| Styling | Tailwind CSS v4 with a small token set; light and dark themes | Consistent, accessible, responsive without a component library. |

## Layout

```
src/
  domain/         Pure logic, no I/O: reward engine, benefit periods, categories, merchants, input guards
  catalog/        Source adapters (built-in sample, gated GitHub source) and the publish/review service
  integrations/   Provider interface, sandbox provider, Plaid placeholder, sync/consent service
  services/       Use cases scoped to a user: accounts, wallet, offers, benefits, analytics
  notifications/  Reminder scanning, in-app notifications, email outbox and transports
  jobs/           Queue, handlers, scheduler
  db/             Drizzle schema and client
  lib/            Crypto, sessions, audit log, form parsing, formatting
  app/            Routes: (auth), (app), quick check, API routes; (app)/actions.ts holds every mutation
tests/            Vitest: engine, benefits, adapters, and database-backed service tests
drizzle/          Generated SQL migrations
```

Dependency direction: `app → services / integrations / catalog → domain`. `domain/` imports nothing outside itself.

## Domain model

- **Identity**: `users`, `sessions`, `user_settings` (reward preference, point valuations, notification preferences, spending profile), `rate_limits`.
- **Catalog** (normalized, versioned): `catalog_sources`, `issuers`, `reward_programs`, `catalog_cards` (published head), `earning_rules`, `catalog_benefits`, `welcome_offers`, `catalog_revisions` (immutable snapshot per version), `catalog_change_requests` (review queue). Every card, rule, benefit, and offer carries `source_id`, `source_url`, `last_reviewed`, `verification` (`verified`, `community`, `unverified`, `flagged`, `expired`), and rules and benefits carry `effective_from` / `effective_to`.
- **Wallet**: `user_cards` (a catalog reference or a custom card definition, optional last 4, open date, category selections, activation confirmations, account snapshot, data source, last sync time), `transactions`, `offers`, `benefit_state`, `benefit_usage`, `spend_trackers`.
- **Integrations**: `connections` (provider, scopes granted, consent and revocation times, encrypted token, health), `sync_runs`.
- **Operations**: `jobs`, `notifications`, `email_outbox`, `audit_log`.

## Key user journeys

1. **Set up a wallet**: sign up → add cards from the catalog or define a custom card → optionally add open date, balances, and due date, or connect an account.
2. **Decide which card to use**: enter a merchant or category and amount → ranked cards with the applied rule, cap usage, offer, assumptions, exclusions, and anything that could not be counted.
3. **Work the offers**: add offers seen in the issuer's app → mark activated → reminders before expiry → mark used.
4. **Use the credits**: see what is left in the current period and when it resets → record usage → reminders before reset → history.
5. **Chase a bonus**: create a tracker → progress from transactions plus manual spend → deadline reminders.
6. **Review the wallet**: analytics by period with the calculation explained → adjust point valuations → discovery and comparison.
7. **Connect and recover**: consent screen with per-scope choices → sync → failure and stale states with retry, reconnect, and revoke.
8. **Maintain the catalog** (editors): fetch from a source → review diffs and conflicts → approve or reject → publish a new version; or edit a card and mark rules flagged or expired.

## Reward engine (`domain/engine.ts`)

Pure functions. For each active card the engine picks the earning rule that yields the most points for the purchase, splitting the purchase when it crosses a spending cap, then values points at the user's cents-per-point. One activated offer per card is added on top. Rules that are flagged, expired, outside their effective dates, portal-only without a portal booking, or unresolved (rotating categories not on file, a choice category not selected) are never counted and are reported back as exclusions or "needs your input". Preferences only break close calls: they change ranking, never the reported value.

## Security and privacy

- **Never collected**: full card numbers, bank usernames, bank passwords, MFA codes. Free-text fields reject anything that looks like a card number (length + Luhn). Last 4 is optional and must be exactly four digits.
- **In transit**: HSTS and security headers are set; production Postgres connections should use TLS.
- **At rest**: provider access tokens are encrypted with AES-256-GCM (`APP_ENCRYPTION_KEY`). Use an encrypted volume or managed Postgres encryption for the database as a whole.
- **Least privilege**: each connection stores the scopes the user granted; sync only requests data for those scopes. Offer activation is a separate, opt-in scope.
- **Authorization**: every service function takes the user id and scopes its queries to it. Cross-user access returns "not found". Covered by tests.
- **Audit trail**: account events, consent grants and revocations, every sync result, offer actions, benefit records, and catalog changes. Never contains secrets or balances. Deleting an account removes the user id from its audit rows.
- **Retention**: only date, merchant, category, and amount are kept for transactions. Revoking a connection can delete everything it synced. Account deletion cascades to all user data.
- **CSRF**: mutations are Server Actions (origin-checked by the framework) with `SameSite=Lax` cookies.

## Accessibility

Semantic landmarks, a skip link, labeled form controls, visible focus, status and alert roles on messages, progress bars with ARIA values, no information by color alone, reduced-motion support, and layouts that work from 375px wide. Forms work without client-side JavaScript except confirmation prompts.

## Known limits

- PGlite is single-process, so in development jobs run inside the web process and `npm run seed` needs the dev server stopped.
- Historical analytics do not apply spending caps to past transactions.
- The merchant directory is small (about 55 merchants). Unknown merchants fall back to a category the user picks.
- No email verification or password reset flow yet (needs real email delivery).
