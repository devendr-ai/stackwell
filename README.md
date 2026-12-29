# Stackwell

A credit card rewards platform: manage the cards in your wallet, see the best card for any purchase with the math shown, track card-linked offers, statement credits, and welcome bonuses, and understand what your wallet is worth.

Stackwell is an independent project. It is not affiliated with, endorsed by, or sponsored by any card issuer, card network, or other rewards app. Card names and card images belong to their issuers and identify products only; card images are loaded from issuer websites without a license (see [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md)). Reward values are estimates, not financial advice.

## Quick start

Requires Node 22+ (developed on Node 24). No database server or Docker is needed for development.

```bash
npm install
npm run dev
```

Open http://localhost:3000 and create an account. Development uses an embedded Postgres (PGlite) stored in `.data/`, runs migrations on start, and publishes the sample card catalog on first boot.

Optional:

```bash
cp .env.example .env.local   # then edit; every variable is documented in the file
npm run seed                 # demo account + sample data (stop `npm run dev` first; embedded DB is single-process)
npm test                     # 76 automated checks
npm run lint && npm run typecheck && npm run build
```

To use the catalog admin, put your email in `ADMIN_EMAILS` in `.env.local` and sign in again.

## What is live, simulated, or waiting

| Area | Status |
| --- | --- |
| Accounts, sessions, settings, data export, account deletion | **Live** |
| Wallet: catalog cards, custom cards, manual balances and transactions | **Live** |
| Best-card recommendations with explanations, caps, rotating and choice categories, offers, preferences | **Live** |
| Offers: manual workflow with search, filters, favorites, reminders, used and expired states | **Live (manual entry)** |
| Benefits, credits, welcome bonus and spend trackers, usage history | **Live (manual entry)** |
| Analytics, card discovery, card comparison | **Live** (uses whatever transactions are on file) |
| In-app notifications, reminder scans, background jobs with retry | **Live** |
| Card catalog | **22 cards, 21 checked against issuer product pages on 2026-11-15** by an automated review (not the full cardmember agreements). Unconfirmed items are labeled |
| Account sync, offer retrieval, offer activation | **Simulated only**, through the built-in sandbox provider. Labeled "Simulated" in the UI |
| Email delivery | **Simulated** unless `SMTP_URL` is set: messages are written to `.data/outbox`. The SMTP path is implemented but has not been tested against a real server |
| Plaid | **Implemented, owner-only.** Needs Plaid keys and `PLAID_ALLOWED_EMAILS`; tested against a fake Plaid API, not yet against Plaid itself |
| fuermosi777/rewards catalog import | **Adapter built, disabled.** The repository has no license; see [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) |
| Browser extension | **Not built.** A quick-check page and bookmarklet cover the use case for now |

More detail: [docs/STATUS.md](docs/STATUS.md).

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): stack, domain model, user journeys, service boundaries, security
- [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md): catalog license review, provenance, the review workflow
- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md): provider research and what each one needs before going live
- [docs/STATUS.md](docs/STATUS.md): what is live, mocked, or pending, and prioritized next steps

## Production notes

- Set `DATABASE_URL` (Postgres, TLS), `APP_ENCRYPTION_KEY`, `APP_URL`, and `ADMIN_EMAILS`. The app refuses to start in production without a real database and an encryption key.
- Run jobs either in-process (default) or with `JOBS_INPROCESS=false` plus `npm run worker`, or an external scheduler calling `POST /api/cron/tick` with `Authorization: Bearer $CRON_SECRET`.
- `GET /api/health` reports database and job-queue health.
- Secrets live only in environment variables. `.env*` files and `.data/` are git-ignored.

## Google sign-in (optional)

1. In Google Cloud Console, create an OAuth consent screen (External) and an OAuth client of type **Web application**.
2. Add `<APP_URL>/api/auth/google/callback` as an authorized redirect URI (for local development: `http://localhost:3000/api/auth/google/callback`).
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. The Google buttons appear only when both are set.

Only the `openid email profile` scopes are requested. If a Google account's verified email matches an existing password account, the two are linked and the old password and sessions are removed, because that account's email was never verified.

## Deploying to Vercel + Neon

1. Import the GitHub repository into Vercel (framework: Next.js). `vercel.json` sets the build command to `npm run vercel-build`, which applies database migrations and then builds.
2. Add a Neon Postgres database from the Vercel Marketplace, or set `DATABASE_URL` yourself. Use the **pooled** connection string.
3. Set environment variables: `APP_ENCRYPTION_KEY`, `CRON_SECRET`, `APP_URL`, `ADMIN_EMAILS`, and optionally `SIGNUP_ALLOWED_EMAILS` to make the site invite-only.
4. Deploy. The sample catalog is published on the first request.

Background jobs on Vercel: there is no long-lived process, so the in-process ticker is off. Jobs run from a daily Vercel Cron (`vercel.json`) and from a throttled after-response pass whenever a signed-in user loads a page. Vercel's free plan allows cron at most once a day; on a paid plan, raise the schedule (for example `*/15 * * * *`).

Preview deployments share the production database unless you give them their own `DATABASE_URL`.

## License

No license has been chosen for this repository yet, which means default copyright applies. Add a `LICENSE` file before accepting contributions or reuse.
