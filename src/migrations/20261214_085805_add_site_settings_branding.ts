import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" ADD COLUMN "seo_logo_on_dark_id" integer;
  ALTER TABLE "site_settings" ADD COLUMN "seo_favicon_id" integer;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_seo_logo_on_dark_id_media_id_fk" FOREIGN KEY ("seo_logo_on_dark_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_seo_favicon_id_media_id_fk" FOREIGN KEY ("seo_favicon_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "site_settings_seo_seo_logo_on_dark_idx" ON "site_settings" USING btree ("seo_logo_on_dark_id");
  CREATE INDEX "site_settings_seo_seo_favicon_idx" ON "site_settings" USING btree ("seo_favicon_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_seo_logo_on_dark_id_media_id_fk";
  
  ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_seo_favicon_id_media_id_fk";
  
  DROP INDEX "site_settings_seo_seo_logo_on_dark_idx";
  DROP INDEX "site_settings_seo_seo_favicon_idx";
  ALTER TABLE "site_settings" DROP COLUMN "seo_logo_on_dark_id";
  ALTER TABLE "site_settings" DROP COLUMN "seo_favicon_id";`)
}
