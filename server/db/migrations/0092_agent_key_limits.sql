ALTER TABLE "agent_keys" ADD COLUMN "access" text DEFAULT 'full' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_keys" ADD COLUMN "expires_at" bigint;