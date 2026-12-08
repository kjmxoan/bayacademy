import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_classes_publish_status" AS ENUM('draft', 'published', 'hidden', 'cancelled');
  CREATE TYPE "public"."enum__classes_v_version_publish_status" AS ENUM('draft', 'published', 'hidden', 'cancelled');
  ALTER TABLE "classes" ADD COLUMN "publish_status" "enum_classes_publish_status";
  ALTER TABLE "classes" ADD COLUMN "cancelled_at" timestamp(3) with time zone;
  ALTER TABLE "classes" ADD COLUMN "cancel_reason" varchar;
  ALTER TABLE "_classes_v" ADD COLUMN "version_publish_status" "enum__classes_v_version_publish_status";
  ALTER TABLE "_classes_v" ADD COLUMN "version_cancelled_at" timestamp(3) with time zone;
  ALTER TABLE "_classes_v" ADD COLUMN "version_cancel_reason" varchar;
  ALTER TABLE "registrations" ADD COLUMN "needs_refund_or_transfer" boolean DEFAULT false;
  CREATE INDEX "classes_publish_status_idx" ON "classes" USING btree ("publish_status");
  CREATE INDEX "_classes_v_version_version_publish_status_idx" ON "_classes_v" USING btree ("version_publish_status");
  CREATE INDEX "registrations_needs_refund_or_transfer_idx" ON "registrations" USING btree ("needs_refund_or_transfer");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "classes_publish_status_idx";
  DROP INDEX "_classes_v_version_version_publish_status_idx";
  DROP INDEX "registrations_needs_refund_or_transfer_idx";
  ALTER TABLE "classes" DROP COLUMN "publish_status";
  ALTER TABLE "classes" DROP COLUMN "cancelled_at";
  ALTER TABLE "classes" DROP COLUMN "cancel_reason";
  ALTER TABLE "_classes_v" DROP COLUMN "version_publish_status";
  ALTER TABLE "_classes_v" DROP COLUMN "version_cancelled_at";
  ALTER TABLE "_classes_v" DROP COLUMN "version_cancel_reason";
  ALTER TABLE "registrations" DROP COLUMN "needs_refund_or_transfer";
  DROP TYPE "public"."enum_classes_publish_status";
  DROP TYPE "public"."enum__classes_v_version_publish_status";`)
}
