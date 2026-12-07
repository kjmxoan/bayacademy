import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "locations" ADD COLUMN "slug_locked" boolean DEFAULT false;
  ALTER TABLE "people" ADD COLUMN "slug_locked" boolean DEFAULT false;
  ALTER TABLE "_people_v" ADD COLUMN "version_slug_locked" boolean DEFAULT false;
  ALTER TABLE "courses" ADD COLUMN "slug_locked" boolean DEFAULT false;
  ALTER TABLE "_courses_v" ADD COLUMN "version_slug_locked" boolean DEFAULT false;
  UPDATE "locations" SET "slug_locked" = true WHERE "active" = true;
  UPDATE "people" SET "slug_locked" = true WHERE "_status" = 'published' OR "id" IN (SELECT DISTINCT "parent_id" FROM "_people_v" WHERE "version__status" = 'published' AND "parent_id" IS NOT NULL);
  UPDATE "_people_v" SET "version_slug_locked" = true WHERE "version__status" = 'published' OR "parent_id" IN (SELECT "id" FROM "people" WHERE "slug_locked" = true);
  UPDATE "courses" SET "slug_locked" = true WHERE "_status" = 'published' OR "id" IN (SELECT DISTINCT "parent_id" FROM "_courses_v" WHERE "version__status" = 'published' AND "parent_id" IS NOT NULL);
  UPDATE "_courses_v" SET "version_slug_locked" = true WHERE "version__status" = 'published' OR "parent_id" IN (SELECT "id" FROM "courses" WHERE "slug_locked" = true);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "locations" DROP COLUMN "slug_locked";
  ALTER TABLE "people" DROP COLUMN "slug_locked";
  ALTER TABLE "_people_v" DROP COLUMN "version_slug_locked";
  ALTER TABLE "courses" DROP COLUMN "slug_locked";
  ALTER TABLE "_courses_v" DROP COLUMN "version_slug_locked";`)
}
