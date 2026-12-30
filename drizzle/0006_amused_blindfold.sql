CREATE TABLE "rotating_quarters" (
	"catalog_card_id" text NOT NULL,
	"quarter" text NOT NULL,
	"title" text NOT NULL,
	"categories" jsonb NOT NULL,
	"merchants" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"exclusions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"activate_from" date,
	"source" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "rotating_quarters_card_quarter" ON "rotating_quarters" USING btree ("catalog_card_id","quarter");