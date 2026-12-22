import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_navigation_header_map_label_side" AS ENUM('right', 'left', 'below');
  ALTER TABLE "navigation_header" ADD COLUMN "zone_code" varchar;
  ALTER TABLE "navigation_header" ADD COLUMN "distance_m" numeric;
  ALTER TABLE "navigation_header" ADD COLUMN "heading_deg" numeric;
  ALTER TABLE "navigation_header" ADD COLUMN "map_label_side" "enum_navigation_header_map_label_side" DEFAULT 'right';
  ALTER TABLE "navigation" ADD COLUMN "bay_world_enabled" boolean DEFAULT false;
  ALTER TABLE "navigation" ADD COLUMN "bay_world_home_label" varchar DEFAULT 'HOMEPOINT';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "navigation_header" DROP COLUMN "zone_code";
  ALTER TABLE "navigation_header" DROP COLUMN "distance_m";
  ALTER TABLE "navigation_header" DROP COLUMN "heading_deg";
  ALTER TABLE "navigation_header" DROP COLUMN "map_label_side";
  ALTER TABLE "navigation" DROP COLUMN "bay_world_enabled";
  ALTER TABLE "navigation" DROP COLUMN "bay_world_home_label";
  DROP TYPE "public"."enum_navigation_header_map_label_side";`)
}
