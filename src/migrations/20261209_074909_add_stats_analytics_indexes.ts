import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "registrations_source_idx" ON "registrations" USING btree ("source");
    CREATE INDEX IF NOT EXISTS "registrations_consent_at_idx" ON "registrations" USING btree ("consent_at");
    CREATE INDEX IF NOT EXISTS "registration_activities_to_status_idx" ON "registration_activities" USING btree ("to_status");
    CREATE INDEX IF NOT EXISTS "registrations_created_at_status_idx" ON "registrations" USING btree ("created_at", "status");
    CREATE INDEX IF NOT EXISTS "registration_activities_reg_to_status_idx" ON "registration_activities" USING btree ("registration_id", "to_status");
    CREATE INDEX IF NOT EXISTS "payments_status_paid_at_idx" ON "payments" USING btree ("status", "paid_at");
    CREATE INDEX IF NOT EXISTS "registrations_assigned_followup_open_idx"
      ON "registrations" USING btree ("assigned_to_id", "next_follow_up_at")
      WHERE "status" IN ('NEW', 'CONTACTED', 'WAITING', 'HELD') AND "next_follow_up_at" IS NOT NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "registrations_assigned_followup_open_idx";
    DROP INDEX IF EXISTS "payments_status_paid_at_idx";
    DROP INDEX IF EXISTS "registration_activities_reg_to_status_idx";
    DROP INDEX IF EXISTS "registrations_created_at_status_idx";
    DROP INDEX IF EXISTS "registration_activities_to_status_idx";
    DROP INDEX IF EXISTS "registrations_consent_at_idx";
    DROP INDEX IF EXISTS "registrations_source_idx";
  `)
}
