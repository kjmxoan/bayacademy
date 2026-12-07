import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_slots_allowed_types" AS ENUM('courses', 'classes', 'posts', 'projects', 'student-stories', 'services', 'testimonials', 'people', 'pages', 'products');
  CREATE TYPE "public"."enum_slots_mode" AS ENUM('manual', 'auto', 'mixed');
  CREATE TYPE "public"."enum_slots_auto_rule_source_type" AS ENUM('courses', 'classes', 'posts', 'projects', 'student-stories', 'services', 'testimonials', 'people', 'pages', 'products');
  CREATE TYPE "public"."enum_slots_auto_rule_status_filter" AS ENUM('published', 'upcoming_classes', 'featured_video');
  CREATE TYPE "public"."enum_slots_auto_rule_sort_by" AS ENUM('newest', 'startDateAsc', 'titleAsc');
  CREATE TYPE "public"."enum_slots_empty_behavior" AS ENUM('hide');
  CREATE TABLE "slots_allowed_types" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_slots_allowed_types",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "slots" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"label" varchar NOT NULL,
  	"enabled" boolean DEFAULT true NOT NULL,
  	"mode" "enum_slots_mode" DEFAULT 'manual' NOT NULL,
  	"limit" numeric DEFAULT 6 NOT NULL,
  	"auto_rule_source_type" "enum_slots_auto_rule_source_type",
  	"auto_rule_term_id" integer,
  	"auto_rule_status_filter" "enum_slots_auto_rule_status_filter" DEFAULT 'published',
  	"auto_rule_sort_by" "enum_slots_auto_rule_sort_by" DEFAULT 'newest',
  	"empty_behavior" "enum_slots_empty_behavior" DEFAULT 'hide' NOT NULL,
  	"title" varchar,
  	"subtitle" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "placement_items" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"slot_id" integer NOT NULL,
  	"order" numeric DEFAULT 0 NOT NULL,
  	"start_at" timestamp(3) with time zone,
  	"end_at" timestamp(3) with time zone,
  	"note" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "placement_items_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"courses_id" integer,
  	"classes_id" integer,
  	"posts_id" integer,
  	"projects_id" integer,
  	"student_stories_id" integer,
  	"services_id" integer,
  	"testimonials_id" integer,
  	"people_id" integer,
  	"pages_id" integer
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "slots_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "placement_items_id" integer;
  ALTER TABLE "slots_allowed_types" ADD CONSTRAINT "slots_allowed_types_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."slots"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slots" ADD CONSTRAINT "slots_auto_rule_term_id_terms_id_fk" FOREIGN KEY ("auto_rule_term_id") REFERENCES "public"."terms"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "placement_items" ADD CONSTRAINT "placement_items_slot_id_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."slots"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "placement_items_rels" ADD CONSTRAINT "placement_items_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."placement_items"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "placement_items_rels" ADD CONSTRAINT "placement_items_rels_courses_fk" FOREIGN KEY ("courses_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "placement_items_rels" ADD CONSTRAINT "placement_items_rels_classes_fk" FOREIGN KEY ("classes_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "placement_items_rels" ADD CONSTRAINT "placement_items_rels_posts_fk" FOREIGN KEY ("posts_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "placement_items_rels" ADD CONSTRAINT "placement_items_rels_projects_fk" FOREIGN KEY ("projects_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "placement_items_rels" ADD CONSTRAINT "placement_items_rels_student_stories_fk" FOREIGN KEY ("student_stories_id") REFERENCES "public"."student_stories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "placement_items_rels" ADD CONSTRAINT "placement_items_rels_services_fk" FOREIGN KEY ("services_id") REFERENCES "public"."services"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "placement_items_rels" ADD CONSTRAINT "placement_items_rels_testimonials_fk" FOREIGN KEY ("testimonials_id") REFERENCES "public"."testimonials"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "placement_items_rels" ADD CONSTRAINT "placement_items_rels_people_fk" FOREIGN KEY ("people_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "placement_items_rels" ADD CONSTRAINT "placement_items_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "slots_allowed_types_order_idx" ON "slots_allowed_types" USING btree ("order");
  CREATE INDEX "slots_allowed_types_parent_idx" ON "slots_allowed_types" USING btree ("parent_id");
  CREATE UNIQUE INDEX "slots_key_idx" ON "slots" USING btree ("key");
  CREATE INDEX "slots_auto_rule_auto_rule_term_idx" ON "slots" USING btree ("auto_rule_term_id");
  CREATE INDEX "slots_updated_at_idx" ON "slots" USING btree ("updated_at");
  CREATE INDEX "slots_created_at_idx" ON "slots" USING btree ("created_at");
  CREATE INDEX "placement_items_slot_idx" ON "placement_items" USING btree ("slot_id");
  CREATE INDEX "placement_items_start_at_idx" ON "placement_items" USING btree ("start_at");
  CREATE INDEX "placement_items_end_at_idx" ON "placement_items" USING btree ("end_at");
  CREATE INDEX "placement_items_updated_at_idx" ON "placement_items" USING btree ("updated_at");
  CREATE INDEX "placement_items_created_at_idx" ON "placement_items" USING btree ("created_at");
  CREATE INDEX "placement_items_rels_order_idx" ON "placement_items_rels" USING btree ("order");
  CREATE INDEX "placement_items_rels_parent_idx" ON "placement_items_rels" USING btree ("parent_id");
  CREATE INDEX "placement_items_rels_path_idx" ON "placement_items_rels" USING btree ("path");
  CREATE INDEX "placement_items_rels_courses_id_idx" ON "placement_items_rels" USING btree ("courses_id");
  CREATE INDEX "placement_items_rels_classes_id_idx" ON "placement_items_rels" USING btree ("classes_id");
  CREATE INDEX "placement_items_rels_posts_id_idx" ON "placement_items_rels" USING btree ("posts_id");
  CREATE INDEX "placement_items_rels_projects_id_idx" ON "placement_items_rels" USING btree ("projects_id");
  CREATE INDEX "placement_items_rels_student_stories_id_idx" ON "placement_items_rels" USING btree ("student_stories_id");
  CREATE INDEX "placement_items_rels_services_id_idx" ON "placement_items_rels" USING btree ("services_id");
  CREATE INDEX "placement_items_rels_testimonials_id_idx" ON "placement_items_rels" USING btree ("testimonials_id");
  CREATE INDEX "placement_items_rels_people_id_idx" ON "placement_items_rels" USING btree ("people_id");
  CREATE INDEX "placement_items_rels_pages_id_idx" ON "placement_items_rels" USING btree ("pages_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_slots_fk" FOREIGN KEY ("slots_id") REFERENCES "public"."slots"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_placement_items_fk" FOREIGN KEY ("placement_items_id") REFERENCES "public"."placement_items"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_slots_id_idx" ON "payload_locked_documents_rels" USING btree ("slots_id");
  CREATE INDEX "payload_locked_documents_rels_placement_items_id_idx" ON "payload_locked_documents_rels" USING btree ("placement_items_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "slots_allowed_types" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "slots" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "placement_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "placement_items_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "slots_allowed_types" CASCADE;
  DROP TABLE "slots" CASCADE;
  DROP TABLE "placement_items" CASCADE;
  DROP TABLE "placement_items_rels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_slots_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_placement_items_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_slots_id_idx";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_placement_items_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "slots_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "placement_items_id";
  DROP TYPE "public"."enum_slots_allowed_types";
  DROP TYPE "public"."enum_slots_mode";
  DROP TYPE "public"."enum_slots_auto_rule_source_type";
  DROP TYPE "public"."enum_slots_auto_rule_status_filter";
  DROP TYPE "public"."enum_slots_auto_rule_sort_by";
  DROP TYPE "public"."enum_slots_empty_behavior";`)
}
