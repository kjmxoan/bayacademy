import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "classes" ADD COLUMN "waitlist_origin_month" varchar;
  ALTER TABLE "classes" ADD COLUMN "waitlist_origin_from_unspecified_location" boolean DEFAULT false;
  ALTER TABLE "classes" ADD COLUMN "waitlist_origin_created_from_group_at" timestamp(3) with time zone;
  ALTER TABLE "_classes_v" ADD COLUMN "version_waitlist_origin_month" varchar;
  ALTER TABLE "_classes_v" ADD COLUMN "version_waitlist_origin_from_unspecified_location" boolean DEFAULT false;
  ALTER TABLE "_classes_v" ADD COLUMN "version_waitlist_origin_created_from_group_at" timestamp(3) with time zone;
  CREATE INDEX "classes_waitlist_origin_waitlist_origin_created_from_gro_idx" ON "classes" USING btree ("waitlist_origin_created_from_group_at");
  CREATE INDEX "_classes_v_version_waitlist_origin_version_waitlist_orig_idx" ON "_classes_v" USING btree ("version_waitlist_origin_created_from_group_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "classes_waitlist_origin_waitlist_origin_created_from_gro_idx";
  DROP INDEX "_classes_v_version_waitlist_origin_version_waitlist_orig_idx";
  ALTER TABLE "classes" DROP COLUMN "waitlist_origin_month";
  ALTER TABLE "classes" DROP COLUMN "waitlist_origin_from_unspecified_location";
  ALTER TABLE "classes" DROP COLUMN "waitlist_origin_created_from_group_at";
  ALTER TABLE "_classes_v" DROP COLUMN "version_waitlist_origin_month";
  ALTER TABLE "_classes_v" DROP COLUMN "version_waitlist_origin_from_unspecified_location";
  ALTER TABLE "_classes_v" DROP COLUMN "version_waitlist_origin_created_from_group_at";`)
}
