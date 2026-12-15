import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_system_audit_logs_action" AS ENUM('starter_content_seed');
  CREATE TABLE "system_audit_logs" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"action" "enum_system_audit_logs_action" NOT NULL,
  	"actor_id" integer,
  	"actor_name" varchar NOT NULL,
  	"at" timestamp(3) with time zone NOT NULL,
  	"total_created" numeric DEFAULT 0 NOT NULL,
  	"summary" varchar NOT NULL,
  	"counts" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "system_audit_logs_id" integer;
  ALTER TABLE "system_audit_logs" ADD CONSTRAINT "system_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "system_audit_logs_action_idx" ON "system_audit_logs" USING btree ("action");
  CREATE INDEX "system_audit_logs_actor_idx" ON "system_audit_logs" USING btree ("actor_id");
  CREATE INDEX "system_audit_logs_at_idx" ON "system_audit_logs" USING btree ("at");
  CREATE INDEX "system_audit_logs_updated_at_idx" ON "system_audit_logs" USING btree ("updated_at");
  CREATE INDEX "system_audit_logs_created_at_idx" ON "system_audit_logs" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_system_audit_logs_fk" FOREIGN KEY ("system_audit_logs_id") REFERENCES "public"."system_audit_logs"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_system_audit_logs_id_idx" ON "payload_locked_documents_rels" USING btree ("system_audit_logs_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "system_audit_logs" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "system_audit_logs" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_system_audit_logs_fk";
  
  DROP INDEX "payload_locked_documents_rels_system_audit_logs_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "system_audit_logs_id";
  DROP TYPE "public"."enum_system_audit_logs_action";`)
}
