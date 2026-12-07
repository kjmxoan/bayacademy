import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_classes_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__classes_v_version_status" AS ENUM('draft', 'published');
  CREATE TABLE "classes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"course_id" integer,
  	"name" varchar,
  	"location_id" integer,
  	"start_date" timestamp(3) with time zone,
  	"end_date" timestamp(3) with time zone,
  	"schedule_note" varchar,
  	"capacity" numeric,
  	"price_vnd" numeric,
  	"registration_deadline" timestamp(3) with time zone,
  	"manually_closed" boolean DEFAULT false,
  	"postponed" boolean DEFAULT false,
  	"postponed_note" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_classes_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "classes_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"people_id" integer
  );
  
  CREATE TABLE "_classes_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_course_id" integer,
  	"version_name" varchar,
  	"version_location_id" integer,
  	"version_start_date" timestamp(3) with time zone,
  	"version_end_date" timestamp(3) with time zone,
  	"version_schedule_note" varchar,
  	"version_capacity" numeric,
  	"version_price_vnd" numeric,
  	"version_registration_deadline" timestamp(3) with time zone,
  	"version_manually_closed" boolean DEFAULT false,
  	"version_postponed" boolean DEFAULT false,
  	"version_postponed_note" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__classes_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "_classes_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"people_id" integer
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "classes_id" integer;
  ALTER TABLE "classes" ADD CONSTRAINT "classes_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "classes" ADD CONSTRAINT "classes_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "classes_rels" ADD CONSTRAINT "classes_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "classes_rels" ADD CONSTRAINT "classes_rels_people_fk" FOREIGN KEY ("people_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_classes_v" ADD CONSTRAINT "_classes_v_parent_id_classes_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_classes_v" ADD CONSTRAINT "_classes_v_version_course_id_courses_id_fk" FOREIGN KEY ("version_course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_classes_v" ADD CONSTRAINT "_classes_v_version_location_id_locations_id_fk" FOREIGN KEY ("version_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_classes_v_rels" ADD CONSTRAINT "_classes_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_classes_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_classes_v_rels" ADD CONSTRAINT "_classes_v_rels_people_fk" FOREIGN KEY ("people_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "classes_course_idx" ON "classes" USING btree ("course_id");
  CREATE INDEX "classes_location_idx" ON "classes" USING btree ("location_id");
  CREATE INDEX "classes_start_date_idx" ON "classes" USING btree ("start_date");
  CREATE INDEX "classes_updated_at_idx" ON "classes" USING btree ("updated_at");
  CREATE INDEX "classes_created_at_idx" ON "classes" USING btree ("created_at");
  CREATE INDEX "classes__status_idx" ON "classes" USING btree ("_status");
  CREATE INDEX "classes_rels_order_idx" ON "classes_rels" USING btree ("order");
  CREATE INDEX "classes_rels_parent_idx" ON "classes_rels" USING btree ("parent_id");
  CREATE INDEX "classes_rels_path_idx" ON "classes_rels" USING btree ("path");
  CREATE INDEX "classes_rels_people_id_idx" ON "classes_rels" USING btree ("people_id");
  CREATE INDEX "_classes_v_parent_idx" ON "_classes_v" USING btree ("parent_id");
  CREATE INDEX "_classes_v_version_version_course_idx" ON "_classes_v" USING btree ("version_course_id");
  CREATE INDEX "_classes_v_version_version_location_idx" ON "_classes_v" USING btree ("version_location_id");
  CREATE INDEX "_classes_v_version_version_start_date_idx" ON "_classes_v" USING btree ("version_start_date");
  CREATE INDEX "_classes_v_version_version_updated_at_idx" ON "_classes_v" USING btree ("version_updated_at");
  CREATE INDEX "_classes_v_version_version_created_at_idx" ON "_classes_v" USING btree ("version_created_at");
  CREATE INDEX "_classes_v_version_version__status_idx" ON "_classes_v" USING btree ("version__status");
  CREATE INDEX "_classes_v_created_at_idx" ON "_classes_v" USING btree ("created_at");
  CREATE INDEX "_classes_v_updated_at_idx" ON "_classes_v" USING btree ("updated_at");
  CREATE INDEX "_classes_v_latest_idx" ON "_classes_v" USING btree ("latest");
  CREATE INDEX "_classes_v_rels_order_idx" ON "_classes_v_rels" USING btree ("order");
  CREATE INDEX "_classes_v_rels_parent_idx" ON "_classes_v_rels" USING btree ("parent_id");
  CREATE INDEX "_classes_v_rels_path_idx" ON "_classes_v_rels" USING btree ("path");
  CREATE INDEX "_classes_v_rels_people_id_idx" ON "_classes_v_rels" USING btree ("people_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_classes_fk" FOREIGN KEY ("classes_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_classes_id_idx" ON "payload_locked_documents_rels" USING btree ("classes_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "classes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "classes_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_classes_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_classes_v_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "classes" CASCADE;
  DROP TABLE "classes_rels" CASCADE;
  DROP TABLE "_classes_v" CASCADE;
  DROP TABLE "_classes_v_rels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_classes_fk";
  
  DROP INDEX "payload_locked_documents_rels_classes_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "classes_id";
  DROP TYPE "public"."enum_classes_status";
  DROP TYPE "public"."enum__classes_v_version_status";`)
}
