import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_registrations_source" ADD VALUE 'facebook' BEFORE 'manual';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "registrations" ALTER COLUMN "source" SET DATA TYPE text;
  ALTER TABLE "registrations" ALTER COLUMN "source" SET DEFAULT 'web'::text;
  DROP TYPE "public"."enum_registrations_source";
  CREATE TYPE "public"."enum_registrations_source" AS ENUM('web', 'phone', 'zalo', 'manual', 'walk_in', 'other');
  ALTER TABLE "registrations" ALTER COLUMN "source" SET DEFAULT 'web'::"public"."enum_registrations_source";
  ALTER TABLE "registrations" ALTER COLUMN "source" SET DATA TYPE "public"."enum_registrations_source" USING "source"::"public"."enum_registrations_source";`)
}
