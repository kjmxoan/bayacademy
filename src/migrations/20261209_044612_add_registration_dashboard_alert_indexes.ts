import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE INDEX "registrations_next_follow_up_at_idx" ON "registrations" USING btree ("next_follow_up_at");
  CREATE INDEX "registrations_held_at_idx" ON "registrations" USING btree ("held_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "registrations_next_follow_up_at_idx";
  DROP INDEX "registrations_held_at_idx";`)
}
