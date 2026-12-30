import { pgTable, text, integer, boolean, timestamp, date, jsonb, doublePrecision, uniqueIndex, index } from "drizzle-orm/pg-core";
import type { NormalizedCard, Verification } from "@/domain/types";

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();

/* ----------------------------- identity ----------------------------- */

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  /** Null for accounts that only sign in with Google. */
  passwordHash: text("password_hash"),
  /** Google account subject id. Stable per Google account; email can change, this cannot. */
  googleSub: text("google_sub").unique(),
  role: text("role").$type<"user" | "admin">().notNull().default("user"),
  createdAt: createdAt(),
});

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  userAgent: text("user_agent"),
  createdAt: createdAt(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: ts("window_start").notNull().defaultNow(),
});

export type RewardPreference = { mode: "max_value" | "cash" | "travel" | "program"; programId?: string | null; boostPct: number };
export type NotificationPrefs = {
  inApp: boolean;
  email: boolean;
  frequency: "instant" | "daily" | "weekly";
  categories: { offers: boolean; benefits: boolean; bonuses: boolean; payments: boolean; integrations: boolean; catalog: boolean };
  offerLeadDays: number;
  benefitLeadDays: number;
  bonusLeadDays: number;
  paymentLeadDays: number;
};
export type SpendingProfile = Record<string, number>; // category -> monthly spend in dollars

export const userSettings = pgTable("user_settings", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  preference: jsonb("preference").$type<RewardPreference>().notNull(),
  valuations: jsonb("valuations").$type<Record<string, number>>().notNull().default({}),
  notifications: jsonb("notifications").$type<NotificationPrefs>().notNull(),
  spendingProfile: jsonb("spending_profile").$type<SpendingProfile>().notNull().default({}),
  /** Do next items the user hid on Home: item key → date hidden. */
  hiddenActions: jsonb("hidden_actions").$type<Record<string, string>>().notNull().default({}),
  lastDigestAt: ts("last_digest_at"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/* ------------------------------ catalog ----------------------------- */

export const catalogSources = pgTable("catalog_sources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  url: text("url"),
  license: text("license").notNull(),
  licenseStatus: text("license_status").$type<"owned" | "permitted" | "unlicensed" | "unknown">().notNull(),
  notes: text("notes"),
  enabled: boolean("enabled").notNull().default(false),
  lastImportAt: ts("last_import_at"),
});

export const issuers = pgTable("issuers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
});

export const rewardPrograms = pgTable("reward_programs", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").$type<"cash" | "transferable" | "airline" | "hotel" | "other">().notNull(),
  unitLabel: text("unit_label").notNull(),
  defaultCpp: doublePrecision("default_cpp").notNull(),
});

/** Head row for the currently published version of a card. Full history lives in catalog_revisions. */
export const catalogCards = pgTable("catalog_cards", {
  id: text("id").primaryKey(),
  issuerId: text("issuer_id").notNull().references(() => issuers.id),
  programId: text("program_id").notNull().references(() => rewardPrograms.id),
  name: text("name").notNull(),
  network: text("network").notNull(),
  variant: text("variant").$type<"personal" | "business">().notNull().default("personal"),
  /** Null when the issuer's page did not state the fee. */
  annualFeeCents: integer("annual_fee_cents"),
  feeWaivedFirstYear: boolean("fee_waived_first_year").notNull().default(false),
  foreignTxFee: boolean("foreign_tx_fee"),
  status: text("status").$type<"active" | "discontinued" | "invite_only">().notNull().default("active"),
  version: integer("version").notNull().default(1),
  sourceId: text("source_id").notNull().references(() => catalogSources.id),
  sourceUrl: text("source_url"),
  verification: text("verification").$type<Verification>().notNull(),
  lastReviewed: date("last_reviewed"),
  publishedAt: ts("published_at").notNull().defaultNow(),
}, (t) => [index("catalog_cards_issuer_idx").on(t.issuerId)]);

export const earningRules = pgTable("earning_rules", {
  id: text("id").primaryKey(), // `${cardId}:${key}` — stable across versions
  cardId: text("card_id").notNull().references(() => catalogCards.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  kind: text("kind").$type<"base" | "category" | "rotating" | "choice" | "top_category">().notNull(),
  multiplier: doublePrecision("multiplier").notNull(),
  categories: jsonb("categories").$type<string[]>().notNull().default([]),
  merchants: jsonb("merchants").$type<string[]>().notNull().default([]),
  choiceOptions: jsonb("choice_options").$type<string[]>().notNull().default([]),
  selectCount: integer("select_count").notNull().default(1),
  channel: text("channel").$type<"any" | "issuer_portal">().notNull().default("any"),
  capAmountCents: integer("cap_amount_cents"),
  capPeriod: text("cap_period").$type<"month" | "quarter" | "year">(),
  capGroup: text("cap_group"),
  requiresActivation: boolean("requires_activation").notNull().default(false),
  cycle: text("cycle"),
  terms: text("terms"),
  exclusions: jsonb("exclusions").$type<string[]>().notNull().default([]),
  effectiveFrom: date("effective_from"),
  effectiveTo: date("effective_to"),
  sourceId: text("source_id").notNull(),
  sourceUrl: text("source_url"),
  verification: text("verification").$type<Verification>().notNull(),
  lastReviewed: date("last_reviewed"),
}, (t) => [index("earning_rules_card_idx").on(t.cardId)]);

export const catalogBenefits = pgTable("catalog_benefits", {
  id: text("id").primaryKey(), // `${cardId}:${key}`
  cardId: text("card_id").notNull().references(() => catalogCards.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  type: text("type").notNull(),
  category: text("category").notNull().default("other"),
  amountCents: integer("amount_cents"),
  periodUnit: text("period_unit").$type<"month" | "quarter" | "half" | "year">(),
  periodCount: integer("period_count").notNull().default(1),
  anchor: text("anchor").$type<"calendar" | "anniversary">(),
  isOneTime: boolean("is_one_time").notNull().default(false),
  requiresEnrollment: boolean("requires_enrollment").notNull().default(false),
  eligibility: text("eligibility"),
  terms: text("terms"),
  effectiveFrom: date("effective_from"),
  effectiveTo: date("effective_to"),
  sourceId: text("source_id").notNull(),
  sourceUrl: text("source_url"),
  verification: text("verification").$type<Verification>().notNull(),
  lastReviewed: date("last_reviewed"),
}, (t) => [index("catalog_benefits_card_idx").on(t.cardId)]);

export const welcomeOffers = pgTable("welcome_offers", {
  id: text("id").primaryKey(),
  cardId: text("card_id").notNull().references(() => catalogCards.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  bonusAmount: integer("bonus_amount").notNull(),
  bonusUnit: text("bonus_unit").$type<"points" | "miles" | "cash">().notNull(),
  spendRequiredCents: integer("spend_required_cents"),
  windowMonths: integer("window_months"),
  expiresOn: date("expires_on"),
  sourceId: text("source_id").notNull(),
  sourceUrl: text("source_url"),
  verification: text("verification").$type<Verification>().notNull(),
  lastReviewed: date("last_reviewed"),
}, (t) => [index("welcome_offers_card_idx").on(t.cardId)]);

/** Immutable snapshot of every published version of a card. */
export const catalogRevisions = pgTable("catalog_revisions", {
  id: id(),
  cardId: text("card_id").notNull(),
  version: integer("version").notNull(),
  snapshot: jsonb("snapshot").$type<NormalizedCard>().notNull(),
  summary: text("summary").notNull(),
  sourceId: text("source_id").notNull(),
  publishedBy: text("published_by"),
  publishedAt: ts("published_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("catalog_revisions_card_version").on(t.cardId, t.version)]);

/** Review queue: imports and user corrections land here and never touch head tables until approved. */
export const changeRequests = pgTable("catalog_change_requests", {
  id: id(),
  kind: text("kind").$type<"import" | "correction">().notNull(),
  sourceId: text("source_id").notNull(),
  cardId: text("card_id").notNull(),
  proposed: jsonb("proposed").$type<NormalizedCard | null>(),
  note: text("note"),
  changes: jsonb("changes").$type<string[]>().notNull().default([]),
  conflicts: jsonb("conflicts").$type<string[]>().notNull().default([]),
  status: text("status").$type<"pending" | "approved" | "rejected">().notNull().default("pending"),
  submittedBy: text("submitted_by"),
  reviewedBy: text("reviewed_by"),
  reviewNote: text("review_note"),
  createdAt: createdAt(),
  reviewedAt: ts("reviewed_at"),
}, (t) => [index("change_requests_status_idx").on(t.status)]);

/* ------------------------------ wallet ------------------------------ */

/** browser = read from the issuer's own web page by the Stackwell browser extension, in the user's signed-in session. */
export type DataSource = "manual" | "sandbox" | "provider" | "browser";
export type ExtraBenefit = { key: string; name: string; amountCents: number; periodUnit: "month" | "quarter" | "half" | "year" | null; anchor: "calendar" | "anniversary" | null; isOneTime: boolean };

export const userCards = pgTable("user_cards", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  catalogCardId: text("catalog_card_id").references(() => catalogCards.id),
  custom: jsonb("custom").$type<NormalizedCard | null>(),
  nickname: text("nickname"),
  last4: text("last4"),
  isActive: boolean("is_active").notNull().default(true),
  openedOn: date("opened_on"),
  closedOn: date("closed_on"),
  /** A date the annual fee was charged or renews; the next renewal repeats yearly from it. */
  feeRenewsOn: date("fee_renews_on"),
  /** "bank" when detected from a synced annual fee charge, "manual" when the user entered it. */
  feeRenewsSource: text("fee_renews_source").$type<"bank" | "manual">(),
  /** Last time the browser extension synced this card's offers. */
  offersSyncedAt: ts("offers_synced_at"),
  // rule id -> user-selected categories (choice / top-category / rotating entered by user)
  selections: jsonb("selections").$type<Record<string, string[]>>().notNull().default({}),
  // rule id -> cycle the user confirmed activation for, e.g. "2026-Q4"
  activations: jsonb("activations").$type<Record<string, string>>().notNull().default({}),
  extraBenefits: jsonb("extra_benefits").$type<ExtraBenefit[]>().notNull().default([]),
  // account snapshot (manual or synced)
  creditLimitCents: integer("credit_limit_cents"),
  balanceCents: integer("balance_cents"),
  statementBalanceCents: integer("statement_balance_cents"),
  minimumPaymentCents: integer("minimum_payment_cents"),
  dueDate: date("due_date"),
  autopay: text("autopay").$type<"unknown" | "off" | "minimum" | "statement" | "full">().notNull().default("unknown"),
  rewardBalance: integer("reward_balance"),
  dataSource: text("data_source").$type<DataSource>().notNull().default("manual"),
  connectionId: text("connection_id"),
  externalAccountId: text("external_account_id"),
  lastSyncedAt: ts("last_synced_at"),
  snapshotUpdatedAt: ts("snapshot_updated_at"),
  createdAt: createdAt(),
}, (t) => [index("user_cards_user_idx").on(t.userId)]);

export const transactions = pgTable("transactions", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  userCardId: text("user_card_id").notNull().references(() => userCards.id, { onDelete: "cascade" }),
  externalId: text("external_id"),
  postedOn: date("posted_on").notNull(),
  merchant: text("merchant").notNull(),
  merchantId: text("merchant_id"),
  category: text("category").notNull(),
  amountCents: integer("amount_cents").notNull(),
  source: text("source").$type<DataSource>().notNull().default("manual"),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("transactions_card_external").on(t.userCardId, t.externalId),
  index("transactions_user_date_idx").on(t.userId, t.postedOn),
]);

export const offers = pgTable("offers", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  userCardId: text("user_card_id").notNull().references(() => userCards.id, { onDelete: "cascade" }),
  merchant: text("merchant").notNull(),
  merchantId: text("merchant_id"),
  rewardKind: text("reward_kind").$type<"percent" | "fixed_cash" | "fixed_points" | "points_per_dollar">().notNull(),
  rewardValue: doublePrecision("reward_value").notNull(),
  maxRewardCents: integer("max_reward_cents"),
  minSpendCents: integer("min_spend_cents"),
  expiresOn: date("expires_on"),
  terms: text("terms"),
  status: text("status").$type<"available" | "activated" | "used">().notNull().default("available"),
  favorite: boolean("favorite").notNull().default(false),
  reminderDays: integer("reminder_days"),
  usedOn: date("used_on"),
  source: text("source").$type<DataSource>().notNull().default("manual"),
  externalId: text("external_id"),
  /** Last time the browser extension saw this offer on the issuer's page. */
  lastSeenAt: ts("last_seen_at"),
  /** When it was added to the card; purchases count toward it from this date. */
  activatedAt: ts("activated_at"),
  /** Statement credit received for it, once matched from card activity (or entered). */
  savedCents: integer("saved_cents"),
  creditTxnId: text("credit_txn_id"),
  createdAt: createdAt(),
}, (t) => [index("offers_user_idx").on(t.userId), uniqueIndex("offers_card_external").on(t.userCardId, t.externalId)]);

/** Quarterly rotating categories refreshed from issuer feeds; overrides catalog/data/rotating.json. */
export const rotatingQuarters = pgTable("rotating_quarters", {
  catalogCardId: text("catalog_card_id").notNull(),
  quarter: text("quarter").notNull(),
  title: text("title").notNull(),
  categories: jsonb("categories").$type<string[]>().notNull(),
  merchants: jsonb("merchants").$type<string[]>().notNull().default([]),
  exclusions: jsonb("exclusions").$type<string[]>().notNull().default([]),
  activateFrom: date("activate_from"),
  source: text("source").notNull(),
  fetchedAt: ts("fetched_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("rotating_quarters_card_quarter").on(t.catalogCardId, t.quarter)]);

/** Tokens the browser extension uses to send offers. Only a SHA-256 hash is stored; the token is shown once. */
export const extensionTokens = pgTable("extension_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  /** extension: can only send offers. mobile: the iPhone app (reads your Stackwell data and sends offers). */
  kind: text("kind").$type<"extension" | "mobile">().notNull().default("extension"),
  lastUsedAt: ts("last_used_at"),
  createdAt: createdAt(),
}, (t) => [index("extension_tokens_user_idx").on(t.userId)]);

/** One-time codes for connecting the iPhone app (PKCE): valid 5 minutes, single use, bound to the app's challenge. */
export const mobileAuthCodes = pgTable("mobile_auth_codes", {
  codeHash: text("code_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  challenge: text("challenge").notNull(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: createdAt(),
});

export const benefitState = pgTable("benefit_state", {
  id: id(),
  userCardId: text("user_card_id").notNull().references(() => userCards.id, { onDelete: "cascade" }),
  benefitKey: text("benefit_key").notNull(),
  enrolled: boolean("enrolled").notNull().default(false),
  hidden: boolean("hidden").notNull().default(false),
  reminderDays: integer("reminder_days"),
}, (t) => [uniqueIndex("benefit_state_card_key").on(t.userCardId, t.benefitKey)]);

export const benefitUsage = pgTable("benefit_usage", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  userCardId: text("user_card_id").notNull().references(() => userCards.id, { onDelete: "cascade" }),
  benefitKey: text("benefit_key").notNull(),
  benefitName: text("benefit_name").notNull(),
  usedOn: date("used_on").notNull(),
  amountCents: integer("amount_cents").notNull(),
  note: text("note"),
  createdAt: createdAt(),
}, (t) => [index("benefit_usage_card_idx").on(t.userCardId, t.benefitKey)]);

export const spendTrackers = pgTable("spend_trackers", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  userCardId: text("user_card_id").notNull().references(() => userCards.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"welcome_bonus" | "spend_threshold">().notNull(),
  title: text("title").notNull(),
  rewardAmount: integer("reward_amount").notNull(),
  rewardUnit: text("reward_unit").$type<"points" | "miles" | "cash">().notNull(),
  spendRequiredCents: integer("spend_required_cents").notNull(),
  manualSpentCents: integer("manual_spent_cents").notNull().default(0),
  startOn: date("start_on").notNull(),
  deadline: date("deadline").notNull(),
  status: text("status").$type<"in_progress" | "earned" | "missed">().notNull().default("in_progress"),
  createdAt: createdAt(),
}, (t) => [index("spend_trackers_user_idx").on(t.userId)]);

/* --------------------------- integrations --------------------------- */

export const connections = pgTable("connections", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  providerId: text("provider_id").notNull(),
  institutionId: text("institution_id").notNull(),
  institutionName: text("institution_name").notNull(),
  status: text("status").$type<"active" | "error" | "reauth_required" | "revoked">().notNull().default("active"),
  scopes: jsonb("scopes").$type<string[]>().notNull(),
  consentedAt: ts("consented_at").notNull(),
  revokedAt: ts("revoked_at"),
  accessTokenEnc: text("access_token_enc"),
  lastSyncAt: ts("last_sync_at"),
  lastSuccessAt: ts("last_success_at"),
  lastError: text("last_error"),
  failureCount: integer("failure_count").notNull().default(0),
  /** Provider pagination cursor for incremental transaction sync (Plaid). */
  syncCursor: text("sync_cursor"),
  createdAt: createdAt(),
}, (t) => [index("connections_user_idx").on(t.userId)]);

export const syncRuns = pgTable("sync_runs", {
  id: id(),
  connectionId: text("connection_id").notNull().references(() => connections.id, { onDelete: "cascade" }),
  trigger: text("trigger").$type<"manual" | "scheduled" | "connect">().notNull(),
  status: text("status").$type<"success" | "failed" | "partial">().notNull(),
  stats: jsonb("stats").$type<Record<string, number>>().notNull().default({}),
  error: text("error"),
  startedAt: ts("started_at").notNull(),
  finishedAt: ts("finished_at").notNull(),
}, (t) => [index("sync_runs_conn_idx").on(t.connectionId)]);

/* ----------------------- jobs & notifications ----------------------- */

export const jobs = pgTable("jobs", {
  id: id(),
  type: text("type").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  status: text("status").$type<"queued" | "running" | "succeeded" | "failed" | "dead">().notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5),
  runAt: ts("run_at").notNull().defaultNow(),
  lockedAt: ts("locked_at"),
  lastError: text("last_error"),
  result: jsonb("result").$type<Record<string, unknown>>(),
  createdAt: createdAt(),
  finishedAt: ts("finished_at"),
}, (t) => [index("jobs_due_idx").on(t.status, t.runAt)]);

export const notifications = pgTable("notifications", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  category: text("category").$type<keyof NotificationPrefs["categories"]>().notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  link: text("link"),
  dedupeKey: text("dedupe_key").notNull(),
  readAt: ts("read_at"),
  emailState: text("email_state").$type<"not_requested" | "pending" | "queued" | "sent" | "failed">().notNull().default("not_requested"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("notifications_user_dedupe").on(t.userId, t.dedupeKey), index("notifications_user_idx").on(t.userId, t.createdAt)]);

export const emailOutbox = pgTable("email_outbox", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  toEmail: text("to_email").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  notificationIds: jsonb("notification_ids").$type<string[]>().notNull().default([]),
  status: text("status").$type<"pending" | "sent" | "failed">().notNull().default("pending"),
  transport: text("transport"),
  error: text("error"),
  createdAt: createdAt(),
  sentAt: ts("sent_at"),
});

/* ------------------------------- audit ------------------------------ */

export const auditLog = pgTable("audit_log", {
  id: id(),
  // nullable + no FK: entries about a deleted account are kept, with the user id removed.
  userId: text("user_id"),
  actor: text("actor").$type<"user" | "system" | "admin">().notNull(),
  action: text("action").notNull(),
  entity: text("entity"),
  entityId: text("entity_id"),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index("audit_user_idx").on(t.userId, t.createdAt)]);
