import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" ADD COLUMN "company_company_name" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "company_tagline" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "company_business_reg_number" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "company_first_issued_date" timestamp(3) with time zone;
  ALTER TABLE "site_settings" ADD COLUMN "company_last_amended_date" timestamp(3) with time zone;
  ALTER TABLE "site_settings" ADD COLUMN "company_amendment_count" numeric;
  ALTER TABLE "site_settings" ADD COLUMN "company_issuing_authority" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "map_map_embed_url" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "map_map_title" varchar DEFAULT 'Vị trí';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" DROP COLUMN "company_company_name";
  ALTER TABLE "site_settings" DROP COLUMN "company_tagline";
  ALTER TABLE "site_settings" DROP COLUMN "company_business_reg_number";
  ALTER TABLE "site_settings" DROP COLUMN "company_first_issued_date";
  ALTER TABLE "site_settings" DROP COLUMN "company_last_amended_date";
  ALTER TABLE "site_settings" DROP COLUMN "company_amendment_count";
  ALTER TABLE "site_settings" DROP COLUMN "company_issuing_authority";
  ALTER TABLE "site_settings" DROP COLUMN "map_map_embed_url";
  ALTER TABLE "site_settings" DROP COLUMN "map_map_title";`)
}
