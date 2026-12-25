CREATE TABLE "mcp_clients" (
	"credential_hash" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"claims_cards" boolean DEFAULT false NOT NULL,
	"seen_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pending_sign_ins" (
	"code_hash" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"expires_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "instance_settings" ALTER COLUMN "email_password_signup" SET DEFAULT false;--> statement-breakpoint
CREATE INDEX "mcp_clients_seen_idx" ON "mcp_clients" USING btree ("seen_at");--> statement-breakpoint
CREATE INDEX "pending_sign_ins_expiry_idx" ON "pending_sign_ins" USING btree ("expires_at");