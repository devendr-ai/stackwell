CREATE TABLE "audit_log" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"entity" text,
	"entity_id" text,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "benefit_state" (
	"id" text PRIMARY KEY NOT NULL,
	"user_card_id" text NOT NULL,
	"benefit_key" text NOT NULL,
	"enrolled" boolean DEFAULT false NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"reminder_days" integer
);
--> statement-breakpoint
CREATE TABLE "benefit_usage" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"user_card_id" text NOT NULL,
	"benefit_key" text NOT NULL,
	"benefit_name" text NOT NULL,
	"used_on" date NOT NULL,
	"amount_cents" integer NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "catalog_benefits" (
	"id" text PRIMARY KEY NOT NULL,
	"card_id" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"type" text NOT NULL,
	"category" text DEFAULT 'other' NOT NULL,
	"amount_cents" integer,
	"period_unit" text,
	"period_count" integer DEFAULT 1 NOT NULL,
	"anchor" text,
	"is_one_time" boolean DEFAULT false NOT NULL,
	"requires_enrollment" boolean DEFAULT false NOT NULL,
	"eligibility" text,
	"terms" text,
	"effective_from" date,
	"effective_to" date,
	"source_id" text NOT NULL,
	"source_url" text,
	"verification" text NOT NULL,
	"last_reviewed" date
);
--> statement-breakpoint
CREATE TABLE "catalog_cards" (
	"id" text PRIMARY KEY NOT NULL,
	"issuer_id" text NOT NULL,
	"program_id" text NOT NULL,
	"name" text NOT NULL,
	"network" text NOT NULL,
	"variant" text DEFAULT 'personal' NOT NULL,
	"annual_fee_cents" integer NOT NULL,
	"fee_waived_first_year" boolean DEFAULT false NOT NULL,
	"foreign_tx_fee" boolean,
	"status" text DEFAULT 'active' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"source_id" text NOT NULL,
	"source_url" text,
	"verification" text NOT NULL,
	"last_reviewed" date,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "catalog_revisions" (
	"id" text PRIMARY KEY NOT NULL,
	"card_id" text NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"summary" text NOT NULL,
	"source_id" text NOT NULL,
	"published_by" text,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "catalog_sources" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"url" text,
	"license" text NOT NULL,
	"license_status" text NOT NULL,
	"notes" text,
	"enabled" boolean DEFAULT false NOT NULL,
	"last_import_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "catalog_change_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"source_id" text NOT NULL,
	"card_id" text NOT NULL,
	"proposed" jsonb,
	"note" text,
	"changes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"conflicts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"submitted_by" text,
	"reviewed_by" text,
	"review_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "connections" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"institution_id" text NOT NULL,
	"institution_name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"scopes" jsonb NOT NULL,
	"consented_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"access_token_enc" text,
	"last_sync_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"last_error" text,
	"failure_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "earning_rules" (
	"id" text PRIMARY KEY NOT NULL,
	"card_id" text NOT NULL,
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"multiplier" double precision NOT NULL,
	"categories" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"merchants" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"choice_options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"select_count" integer DEFAULT 1 NOT NULL,
	"channel" text DEFAULT 'any' NOT NULL,
	"cap_amount_cents" integer,
	"cap_period" text,
	"cap_group" text,
	"requires_activation" boolean DEFAULT false NOT NULL,
	"cycle" text,
	"terms" text,
	"exclusions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"effective_from" date,
	"effective_to" date,
	"source_id" text NOT NULL,
	"source_url" text,
	"verification" text NOT NULL,
	"last_reviewed" date
);
--> statement-breakpoint
CREATE TABLE "email_outbox" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"to_email" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"notification_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"transport" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "issuers" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_at" timestamp with time zone,
	"last_error" text,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "jobs_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"link" text,
	"dedupe_key" text NOT NULL,
	"read_at" timestamp with time zone,
	"email_state" text DEFAULT 'not_requested' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "offers" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"user_card_id" text NOT NULL,
	"merchant" text NOT NULL,
	"merchant_id" text,
	"reward_kind" text NOT NULL,
	"reward_value" double precision NOT NULL,
	"max_reward_cents" integer,
	"min_spend_cents" integer,
	"expires_on" date,
	"terms" text,
	"status" text DEFAULT 'available' NOT NULL,
	"favorite" boolean DEFAULT false NOT NULL,
	"reminder_days" integer,
	"used_on" date,
	"source" text DEFAULT 'manual' NOT NULL,
	"external_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"window_start" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reward_programs" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"unit_label" text NOT NULL,
	"default_cpp" double precision NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "spend_trackers" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"user_card_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"reward_amount" integer NOT NULL,
	"reward_unit" text NOT NULL,
	"spend_required_cents" integer NOT NULL,
	"manual_spent_cents" integer DEFAULT 0 NOT NULL,
	"start_on" date NOT NULL,
	"deadline" date NOT NULL,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"connection_id" text NOT NULL,
	"trigger" text NOT NULL,
	"status" text NOT NULL,
	"stats" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error" text,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"user_card_id" text NOT NULL,
	"external_id" text,
	"posted_on" date NOT NULL,
	"merchant" text NOT NULL,
	"merchant_id" text,
	"category" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_cards" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"catalog_card_id" text,
	"custom" jsonb,
	"nickname" text,
	"last4" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"opened_on" date,
	"closed_on" date,
	"selections" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"activations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"extra_benefits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"credit_limit_cents" integer,
	"balance_cents" integer,
	"statement_balance_cents" integer,
	"minimum_payment_cents" integer,
	"due_date" date,
	"autopay" text DEFAULT 'unknown' NOT NULL,
	"reward_balance" integer,
	"data_source" text DEFAULT 'manual' NOT NULL,
	"connection_id" text,
	"external_account_id" text,
	"last_synced_at" timestamp with time zone,
	"snapshot_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"preference" jsonb NOT NULL,
	"valuations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notifications" jsonb NOT NULL,
	"spending_profile" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_digest_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'user' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "welcome_offers" (
	"id" text PRIMARY KEY NOT NULL,
	"card_id" text NOT NULL,
	"description" text NOT NULL,
	"bonus_amount" integer NOT NULL,
	"bonus_unit" text NOT NULL,
	"spend_required_cents" integer,
	"window_months" integer,
	"expires_on" date,
	"source_id" text NOT NULL,
	"source_url" text,
	"verification" text NOT NULL,
	"last_reviewed" date
);
--> statement-breakpoint
ALTER TABLE "benefit_state" ADD CONSTRAINT "benefit_state_user_card_id_user_cards_id_fk" FOREIGN KEY ("user_card_id") REFERENCES "public"."user_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "benefit_usage" ADD CONSTRAINT "benefit_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "benefit_usage" ADD CONSTRAINT "benefit_usage_user_card_id_user_cards_id_fk" FOREIGN KEY ("user_card_id") REFERENCES "public"."user_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_benefits" ADD CONSTRAINT "catalog_benefits_card_id_catalog_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."catalog_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_cards" ADD CONSTRAINT "catalog_cards_issuer_id_issuers_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_cards" ADD CONSTRAINT "catalog_cards_program_id_reward_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."reward_programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_cards" ADD CONSTRAINT "catalog_cards_source_id_catalog_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."catalog_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "earning_rules" ADD CONSTRAINT "earning_rules_card_id_catalog_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."catalog_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_user_card_id_user_cards_id_fk" FOREIGN KEY ("user_card_id") REFERENCES "public"."user_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spend_trackers" ADD CONSTRAINT "spend_trackers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spend_trackers" ADD CONSTRAINT "spend_trackers_user_card_id_user_cards_id_fk" FOREIGN KEY ("user_card_id") REFERENCES "public"."user_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_connection_id_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_card_id_user_cards_id_fk" FOREIGN KEY ("user_card_id") REFERENCES "public"."user_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_cards" ADD CONSTRAINT "user_cards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_cards" ADD CONSTRAINT "user_cards_catalog_card_id_catalog_cards_id_fk" FOREIGN KEY ("catalog_card_id") REFERENCES "public"."catalog_cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "welcome_offers" ADD CONSTRAINT "welcome_offers_card_id_catalog_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."catalog_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_user_idx" ON "audit_log" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "benefit_state_card_key" ON "benefit_state" USING btree ("user_card_id","benefit_key");--> statement-breakpoint
CREATE INDEX "benefit_usage_card_idx" ON "benefit_usage" USING btree ("user_card_id","benefit_key");--> statement-breakpoint
CREATE INDEX "catalog_benefits_card_idx" ON "catalog_benefits" USING btree ("card_id");--> statement-breakpoint
CREATE INDEX "catalog_cards_issuer_idx" ON "catalog_cards" USING btree ("issuer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "catalog_revisions_card_version" ON "catalog_revisions" USING btree ("card_id","version");--> statement-breakpoint
CREATE INDEX "change_requests_status_idx" ON "catalog_change_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "connections_user_idx" ON "connections" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "earning_rules_card_idx" ON "earning_rules" USING btree ("card_id");--> statement-breakpoint
CREATE INDEX "jobs_due_idx" ON "jobs" USING btree ("status","run_at");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_user_dedupe" ON "notifications" USING btree ("user_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "offers_user_idx" ON "offers" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "offers_card_external" ON "offers" USING btree ("user_card_id","external_id");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "spend_trackers_user_idx" ON "spend_trackers" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sync_runs_conn_idx" ON "sync_runs" USING btree ("connection_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_card_external" ON "transactions" USING btree ("user_card_id","external_id");--> statement-breakpoint
CREATE INDEX "transactions_user_date_idx" ON "transactions" USING btree ("user_id","posted_on");--> statement-breakpoint
CREATE INDEX "user_cards_user_idx" ON "user_cards" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "welcome_offers_card_idx" ON "welcome_offers" USING btree ("card_id");