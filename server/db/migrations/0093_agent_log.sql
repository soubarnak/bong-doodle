CREATE TABLE "agent_log" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"tool" text NOT NULL,
	"agent" text NOT NULL,
	"canvas_id" text,
	"canvas_name" text,
	"subject" text,
	"detail" text,
	"at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "agent_log_user_at_idx" ON "agent_log" USING btree ("user_id","at");