import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "students" ADD COLUMN "google_sub" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "features_google_login" boolean DEFAULT false;
  CREATE UNIQUE INDEX "students_google_sub_idx" ON "students" USING btree ("google_sub");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "students_google_sub_idx";
  ALTER TABLE "students" DROP COLUMN "google_sub";
  ALTER TABLE "site_settings" DROP COLUMN "features_google_login";`)
}
