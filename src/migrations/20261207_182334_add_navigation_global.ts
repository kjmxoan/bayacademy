import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_navigation_header_children_link_type" AS ENUM('term', 'content', 'page', 'url');
  CREATE TYPE "public"."enum_navigation_header_children_feature_flag" AS ENUM('store', 'accounts', 'onlinePayment');
  CREATE TYPE "public"."enum_navigation_header_link_type" AS ENUM('term', 'content', 'page', 'url');
  CREATE TYPE "public"."enum_navigation_header_feature_flag" AS ENUM('store', 'accounts', 'onlinePayment');
  CREATE TYPE "public"."enum_navigation_footer_items_link_type" AS ENUM('term', 'content', 'page', 'url');
  CREATE TYPE "public"."enum_navigation_footer_items_feature_flag" AS ENUM('store', 'accounts', 'onlinePayment');
  CREATE TYPE "public"."enum_navigation_footer_feature_flag" AS ENUM('store', 'accounts', 'onlinePayment');
  CREATE TABLE "navigation_header_children" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"link_type" "enum_navigation_header_children_link_type" DEFAULT 'url' NOT NULL,
  	"term_target_id" integer,
  	"page_target_id" integer,
  	"url" varchar,
  	"open_in_new_tab" boolean DEFAULT false,
  	"visible" boolean DEFAULT true NOT NULL,
  	"feature_flag" "enum_navigation_header_children_feature_flag"
  );
  
  CREATE TABLE "navigation_header" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"link_type" "enum_navigation_header_link_type" DEFAULT 'url' NOT NULL,
  	"term_target_id" integer,
  	"page_target_id" integer,
  	"url" varchar,
  	"open_in_new_tab" boolean DEFAULT false,
  	"visible" boolean DEFAULT true NOT NULL,
  	"feature_flag" "enum_navigation_header_feature_flag"
  );
  
  CREATE TABLE "navigation_footer_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"link_type" "enum_navigation_footer_items_link_type" DEFAULT 'url' NOT NULL,
  	"term_target_id" integer,
  	"page_target_id" integer,
  	"url" varchar,
  	"open_in_new_tab" boolean DEFAULT false,
  	"visible" boolean DEFAULT true NOT NULL,
  	"feature_flag" "enum_navigation_footer_items_feature_flag"
  );
  
  CREATE TABLE "navigation_footer" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"visible" boolean DEFAULT true NOT NULL,
  	"feature_flag" "enum_navigation_footer_feature_flag"
  );
  
  CREATE TABLE "navigation" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "navigation_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"courses_id" integer,
  	"projects_id" integer,
  	"posts_id" integer,
  	"services_id" integer,
  	"people_id" integer,
  	"student_stories_id" integer
  );
  
  ALTER TABLE "navigation_header_children" ADD CONSTRAINT "navigation_header_children_term_target_id_terms_id_fk" FOREIGN KEY ("term_target_id") REFERENCES "public"."terms"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "navigation_header_children" ADD CONSTRAINT "navigation_header_children_page_target_id_pages_id_fk" FOREIGN KEY ("page_target_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "navigation_header_children" ADD CONSTRAINT "navigation_header_children_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation_header"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_header" ADD CONSTRAINT "navigation_header_term_target_id_terms_id_fk" FOREIGN KEY ("term_target_id") REFERENCES "public"."terms"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "navigation_header" ADD CONSTRAINT "navigation_header_page_target_id_pages_id_fk" FOREIGN KEY ("page_target_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "navigation_header" ADD CONSTRAINT "navigation_header_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_footer_items" ADD CONSTRAINT "navigation_footer_items_term_target_id_terms_id_fk" FOREIGN KEY ("term_target_id") REFERENCES "public"."terms"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "navigation_footer_items" ADD CONSTRAINT "navigation_footer_items_page_target_id_pages_id_fk" FOREIGN KEY ("page_target_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "navigation_footer_items" ADD CONSTRAINT "navigation_footer_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation_footer"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_footer" ADD CONSTRAINT "navigation_footer_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_rels" ADD CONSTRAINT "navigation_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."navigation"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_rels" ADD CONSTRAINT "navigation_rels_courses_fk" FOREIGN KEY ("courses_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_rels" ADD CONSTRAINT "navigation_rels_projects_fk" FOREIGN KEY ("projects_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_rels" ADD CONSTRAINT "navigation_rels_posts_fk" FOREIGN KEY ("posts_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_rels" ADD CONSTRAINT "navigation_rels_services_fk" FOREIGN KEY ("services_id") REFERENCES "public"."services"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_rels" ADD CONSTRAINT "navigation_rels_people_fk" FOREIGN KEY ("people_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_rels" ADD CONSTRAINT "navigation_rels_student_stories_fk" FOREIGN KEY ("student_stories_id") REFERENCES "public"."student_stories"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "navigation_header_children_order_idx" ON "navigation_header_children" USING btree ("_order");
  CREATE INDEX "navigation_header_children_parent_id_idx" ON "navigation_header_children" USING btree ("_parent_id");
  CREATE INDEX "navigation_header_children_term_target_idx" ON "navigation_header_children" USING btree ("term_target_id");
  CREATE INDEX "navigation_header_children_page_target_idx" ON "navigation_header_children" USING btree ("page_target_id");
  CREATE INDEX "navigation_header_order_idx" ON "navigation_header" USING btree ("_order");
  CREATE INDEX "navigation_header_parent_id_idx" ON "navigation_header" USING btree ("_parent_id");
  CREATE INDEX "navigation_header_term_target_idx" ON "navigation_header" USING btree ("term_target_id");
  CREATE INDEX "navigation_header_page_target_idx" ON "navigation_header" USING btree ("page_target_id");
  CREATE INDEX "navigation_footer_items_order_idx" ON "navigation_footer_items" USING btree ("_order");
  CREATE INDEX "navigation_footer_items_parent_id_idx" ON "navigation_footer_items" USING btree ("_parent_id");
  CREATE INDEX "navigation_footer_items_term_target_idx" ON "navigation_footer_items" USING btree ("term_target_id");
  CREATE INDEX "navigation_footer_items_page_target_idx" ON "navigation_footer_items" USING btree ("page_target_id");
  CREATE INDEX "navigation_footer_order_idx" ON "navigation_footer" USING btree ("_order");
  CREATE INDEX "navigation_footer_parent_id_idx" ON "navigation_footer" USING btree ("_parent_id");
  CREATE INDEX "navigation_rels_order_idx" ON "navigation_rels" USING btree ("order");
  CREATE INDEX "navigation_rels_parent_idx" ON "navigation_rels" USING btree ("parent_id");
  CREATE INDEX "navigation_rels_path_idx" ON "navigation_rels" USING btree ("path");
  CREATE INDEX "navigation_rels_courses_id_idx" ON "navigation_rels" USING btree ("courses_id");
  CREATE INDEX "navigation_rels_projects_id_idx" ON "navigation_rels" USING btree ("projects_id");
  CREATE INDEX "navigation_rels_posts_id_idx" ON "navigation_rels" USING btree ("posts_id");
  CREATE INDEX "navigation_rels_services_id_idx" ON "navigation_rels" USING btree ("services_id");
  CREATE INDEX "navigation_rels_people_id_idx" ON "navigation_rels" USING btree ("people_id");
  CREATE INDEX "navigation_rels_student_stories_id_idx" ON "navigation_rels" USING btree ("student_stories_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "navigation_header_children" CASCADE;
  DROP TABLE "navigation_header" CASCADE;
  DROP TABLE "navigation_footer_items" CASCADE;
  DROP TABLE "navigation_footer" CASCADE;
  DROP TABLE "navigation" CASCADE;
  DROP TABLE "navigation_rels" CASCADE;
  DROP TYPE "public"."enum_navigation_header_children_link_type";
  DROP TYPE "public"."enum_navigation_header_children_feature_flag";
  DROP TYPE "public"."enum_navigation_header_link_type";
  DROP TYPE "public"."enum_navigation_header_feature_flag";
  DROP TYPE "public"."enum_navigation_footer_items_link_type";
  DROP TYPE "public"."enum_navigation_footer_items_feature_flag";
  DROP TYPE "public"."enum_navigation_footer_feature_flag";`)
}
