import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_courses_level" AS ENUM('beginner', 'intermediate', 'advanced');
  CREATE TYPE "public"."enum__courses_v_version_level" AS ENUM('beginner', 'intermediate', 'advanced');
  ALTER TABLE "courses" ADD COLUMN "level" "enum_courses_level";
  ALTER TABLE "courses" ADD COLUMN "duration_label" varchar;
  ALTER TABLE "_courses_v" ADD COLUMN "version_level" "enum__courses_v_version_level";
  ALTER TABLE "_courses_v" ADD COLUMN "version_duration_label" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "courses" DROP COLUMN "level";
  ALTER TABLE "courses" DROP COLUMN "duration_label";
  ALTER TABLE "_courses_v" DROP COLUMN "version_level";
  ALTER TABLE "_courses_v" DROP COLUMN "version_duration_label";
  DROP TYPE "public"."enum_courses_level";
  DROP TYPE "public"."enum__courses_v_version_level";`)
}
