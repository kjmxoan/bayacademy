import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_slots_hero_secondary_cta" AS ENUM('auto', 'map', 'showreel', 'none');
  ALTER TABLE "slots" ADD COLUMN "hero_secondary_cta" "enum_slots_hero_secondary_cta" DEFAULT 'auto';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "slots" DROP COLUMN "hero_secondary_cta";
  DROP TYPE "public"."enum_slots_hero_secondary_cta";`)
}
