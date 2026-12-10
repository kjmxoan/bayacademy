import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_privacy_audit_logs_action" AS ENUM('lookup', 'export_json', 'export_csv', 'anonymize', 'delete');
  CREATE TABLE "privacy_audit_logs" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"actor_id" integer,
  	"actor_name" varchar NOT NULL,
  	"at" timestamp(3) with time zone NOT NULL,
  	"action" "enum_privacy_audit_logs_action" NOT NULL,
  	"masked_phone" varchar NOT NULL,
  	"reason" varchar NOT NULL,
  	"affected_registrations" numeric DEFAULT 0 NOT NULL,
  	"affected_activities" numeric DEFAULT 0 NOT NULL,
  	"affected_payments" numeric DEFAULT 0 NOT NULL,
  	"affected_student_stories" numeric DEFAULT 0 NOT NULL,
  	"affected_total" numeric DEFAULT 0 NOT NULL,
  	"affected_codes" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "student_stories" ADD COLUMN "student_phone" varchar;
  ALTER TABLE "_student_stories_v" ADD COLUMN "version_student_phone" varchar;
  ALTER TABLE "registrations" ADD COLUMN "anonymized_at" timestamp(3) with time zone;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "privacy_audit_logs_id" integer;
  ALTER TABLE "privacy_audit_logs" ADD CONSTRAINT "privacy_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "privacy_audit_logs_actor_idx" ON "privacy_audit_logs" USING btree ("actor_id");
  CREATE INDEX "privacy_audit_logs_at_idx" ON "privacy_audit_logs" USING btree ("at");
  CREATE INDEX "privacy_audit_logs_action_idx" ON "privacy_audit_logs" USING btree ("action");
  CREATE INDEX "privacy_audit_logs_masked_phone_idx" ON "privacy_audit_logs" USING btree ("masked_phone");
  CREATE INDEX "privacy_audit_logs_updated_at_idx" ON "privacy_audit_logs" USING btree ("updated_at");
  CREATE INDEX "privacy_audit_logs_created_at_idx" ON "privacy_audit_logs" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_privacy_audit_logs_fk" FOREIGN KEY ("privacy_audit_logs_id") REFERENCES "public"."privacy_audit_logs"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "student_stories_student_phone_idx" ON "student_stories" USING btree ("student_phone");
  CREATE INDEX "_student_stories_v_version_version_student_phone_idx" ON "_student_stories_v" USING btree ("version_student_phone");
  CREATE INDEX "registrations_anonymized_at_idx" ON "registrations" USING btree ("anonymized_at");
  CREATE INDEX "payload_locked_documents_rels_privacy_audit_logs_id_idx" ON "payload_locked_documents_rels" USING btree ("privacy_audit_logs_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "privacy_audit_logs" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "privacy_audit_logs" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_privacy_audit_logs_fk";
  
  DROP INDEX "student_stories_student_phone_idx";
  DROP INDEX "_student_stories_v_version_version_student_phone_idx";
  DROP INDEX "registrations_anonymized_at_idx";
  DROP INDEX "payload_locked_documents_rels_privacy_audit_logs_id_idx";
  ALTER TABLE "student_stories" DROP COLUMN "student_phone";
  ALTER TABLE "_student_stories_v" DROP COLUMN "version_student_phone";
  ALTER TABLE "registrations" DROP COLUMN "anonymized_at";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "privacy_audit_logs_id";
  DROP TYPE "public"."enum_privacy_audit_logs_action";`)
}
