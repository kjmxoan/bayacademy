import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "registrations_preferred_month_idx"
      ON "registrations" USING btree ("preferred_month");
    CREATE INDEX IF NOT EXISTS "registrations_waiting_group_idx"
      ON "registrations" USING btree ("course_id", "preferred_location_id", "preferred_month")
      WHERE "status" = 'WAITING';
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "registrations_waiting_group_idx";
    DROP INDEX IF EXISTS "registrations_preferred_month_idx";
  `)
}
