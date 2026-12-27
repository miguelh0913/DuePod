CREATE TYPE "public"."track_status" AS ENUM('pending_upload', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "tracks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"r2_object_key" text NOT NULL,
	"title" text NOT NULL,
	"artist" text,
	"original_filename" text NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"status" "track_status" DEFAULT 'pending_upload' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tracks_r2_object_key_unique" UNIQUE("r2_object_key"),
	CONSTRAINT "tracks_file_size_range" CHECK ("tracks"."file_size_bytes" > 0 AND "tracks"."file_size_bytes" <= 15728640)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "mood_emoji" text;--> statement-breakpoint
ALTER TABLE "tracks" ADD CONSTRAINT "tracks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tracks_user_created_at_idx" ON "tracks" USING btree ("user_id","created_at" DESC NULLS LAST);