ALTER TABLE "offers" ADD COLUMN "activated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "saved_cents" integer;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "credit_txn_id" text;