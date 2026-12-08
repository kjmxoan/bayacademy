import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "placement_items" ADD COLUMN "enabled" boolean DEFAULT true NOT NULL;
  CREATE INDEX "placement_items_enabled_idx" ON "placement_items" USING btree ("enabled");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "placement_items_enabled_idx";
  ALTER TABLE "placement_items" DROP COLUMN "enabled";`)
}
