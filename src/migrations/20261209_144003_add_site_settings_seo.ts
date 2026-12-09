import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" ADD COLUMN "seo_logo_id" integer;
  ALTER TABLE "site_settings" ADD COLUMN "seo_default_description" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "seo_default_og_image_id" integer;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_seo_logo_id_media_id_fk" FOREIGN KEY ("seo_logo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_seo_default_og_image_id_media_id_fk" FOREIGN KEY ("seo_default_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "site_settings_seo_seo_logo_idx" ON "site_settings" USING btree ("seo_logo_id");
  CREATE INDEX "site_settings_seo_seo_default_og_image_idx" ON "site_settings" USING btree ("seo_default_og_image_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_seo_logo_id_media_id_fk";
  
  ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_seo_default_og_image_id_media_id_fk";
  
  DROP INDEX "site_settings_seo_seo_logo_idx";
  DROP INDEX "site_settings_seo_seo_default_og_image_idx";
  ALTER TABLE "site_settings" DROP COLUMN "seo_logo_id";
  ALTER TABLE "site_settings" DROP COLUMN "seo_default_description";
  ALTER TABLE "site_settings" DROP COLUMN "seo_default_og_image_id";`)
}
