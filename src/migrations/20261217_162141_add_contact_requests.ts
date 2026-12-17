import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_contact_requests_status_history_from_status" AS ENUM('new', 'in_progress', 'resolved', 'closed');
  CREATE TYPE "public"."enum_contact_requests_status_history_to_status" AS ENUM('new', 'in_progress', 'resolved', 'closed');
  CREATE TYPE "public"."enum_contact_requests_type" AS ENUM('contact', 'complaint');
  CREATE TYPE "public"."enum_contact_requests_status" AS ENUM('new', 'in_progress', 'resolved', 'closed');
  CREATE TYPE "public"."enum_contact_requests_source" AS ENUM('web', 'phone', 'zalo', 'facebook', 'manual', 'walk_in', 'other');
  CREATE TABLE "contact_requests_status_history" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"from_status" "enum_contact_requests_status_history_from_status",
  	"to_status" "enum_contact_requests_status_history_to_status" NOT NULL,
  	"actor_id" integer,
  	"actor_name" varchar,
  	"at" timestamp(3) with time zone NOT NULL,
  	"note" varchar
  );
  
  CREATE TABLE "contact_requests" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"code" varchar NOT NULL,
  	"type" "enum_contact_requests_type" DEFAULT 'contact' NOT NULL,
  	"status" "enum_contact_requests_status" DEFAULT 'new' NOT NULL,
  	"full_name" varchar NOT NULL,
  	"phone" varchar NOT NULL,
  	"email" varchar,
  	"related_registration_code" varchar,
  	"subject" varchar NOT NULL,
  	"message" varchar NOT NULL,
  	"internal_note" varchar,
  	"assigned_to_id" integer,
  	"resolved_at" timestamp(3) with time zone,
  	"anonymized_at" timestamp(3) with time zone,
  	"consent_confirmed" boolean DEFAULT false NOT NULL,
  	"consent_at" timestamp(3) with time zone,
  	"source" "enum_contact_requests_source" DEFAULT 'web' NOT NULL,
  	"utm_source" varchar,
  	"utm_medium" varchar,
  	"utm_campaign" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "contact_requests_id" integer;
  ALTER TABLE "contact_requests_status_history" ADD CONSTRAINT "contact_requests_status_history_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "contact_requests_status_history" ADD CONSTRAINT "contact_requests_status_history_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."contact_requests"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "contact_requests" ADD CONSTRAINT "contact_requests_assigned_to_id_users_id_fk" FOREIGN KEY ("assigned_to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "contact_requests_status_history_order_idx" ON "contact_requests_status_history" USING btree ("_order");
  CREATE INDEX "contact_requests_status_history_parent_id_idx" ON "contact_requests_status_history" USING btree ("_parent_id");
  CREATE INDEX "contact_requests_status_history_actor_idx" ON "contact_requests_status_history" USING btree ("actor_id");
  CREATE UNIQUE INDEX "contact_requests_code_idx" ON "contact_requests" USING btree ("code");
  CREATE INDEX "contact_requests_type_idx" ON "contact_requests" USING btree ("type");
  CREATE INDEX "contact_requests_status_idx" ON "contact_requests" USING btree ("status");
  CREATE INDEX "contact_requests_phone_idx" ON "contact_requests" USING btree ("phone");
  CREATE INDEX "contact_requests_assigned_to_idx" ON "contact_requests" USING btree ("assigned_to_id");
  CREATE INDEX "contact_requests_updated_at_idx" ON "contact_requests" USING btree ("updated_at");
  CREATE INDEX "contact_requests_created_at_idx" ON "contact_requests" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_contact_requests_fk" FOREIGN KEY ("contact_requests_id") REFERENCES "public"."contact_requests"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_contact_requests_id_idx" ON "payload_locked_documents_rels" USING btree ("contact_requests_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_contact_requests_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_contact_requests_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "contact_requests_id";
  ALTER TABLE "contact_requests_status_history" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "contact_requests" DISABLE ROW LEVEL SECURITY;
  DROP TABLE IF EXISTS "contact_requests_status_history" CASCADE;
  DROP TABLE IF EXISTS "contact_requests" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_contact_requests_status_history_from_status";
  DROP TYPE IF EXISTS "public"."enum_contact_requests_status_history_to_status";
  DROP TYPE IF EXISTS "public"."enum_contact_requests_type";
  DROP TYPE IF EXISTS "public"."enum_contact_requests_status";
  DROP TYPE IF EXISTS "public"."enum_contact_requests_source";`)
}
