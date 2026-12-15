import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_system_audit_logs_action" ADD VALUE 'class_complete';
  ALTER TABLE "registrations" ADD COLUMN "certificate_number" varchar;
  CREATE UNIQUE INDEX "registrations_certificate_number_idx" ON "registrations" USING btree ("certificate_number");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "system_audit_logs" ALTER COLUMN "action" SET DATA TYPE text;
  DROP TYPE "public"."enum_system_audit_logs_action";
  CREATE TYPE "public"."enum_system_audit_logs_action" AS ENUM('starter_content_seed');
  ALTER TABLE "system_audit_logs" ALTER COLUMN "action" SET DATA TYPE "public"."enum_system_audit_logs_action" USING "action"::"public"."enum_system_audit_logs_action";
  DROP INDEX "registrations_certificate_number_idx";
  ALTER TABLE "registrations" DROP COLUMN "certificate_number";`)
}
