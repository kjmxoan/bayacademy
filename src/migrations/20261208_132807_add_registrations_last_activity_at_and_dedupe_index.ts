import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "registrations" ADD COLUMN "last_activity_at" timestamp(3) with time zone;
    UPDATE "registrations"
      SET "last_activity_at" = COALESCE("consent_at", "updated_at", "created_at", NOW())
      WHERE "last_activity_at" IS NULL;
    ALTER TABLE "registrations" ALTER COLUMN "last_activity_at" SET DEFAULT NOW();
    ALTER TABLE "registrations" ALTER COLUMN "last_activity_at" SET NOT NULL;
    CREATE INDEX "registrations_last_activity_at_idx" ON "registrations" USING btree ("last_activity_at");
    CREATE UNIQUE INDEX IF NOT EXISTS "registrations_open_phone_course_unique_idx"
      ON "registrations" ("phone", "course_id")
      WHERE "status" IN ('NEW', 'CONTACTED', 'WAITING', 'HELD');
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "registrations_open_phone_course_unique_idx";
    DROP INDEX IF EXISTS "registrations_last_activity_at_idx";
    ALTER TABLE "registrations" DROP COLUMN IF EXISTS "last_activity_at";
  `)
}
