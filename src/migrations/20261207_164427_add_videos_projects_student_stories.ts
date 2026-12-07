import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_courses_videos_provider" AS ENUM('youtube', 'vimeo');
  CREATE TYPE "public"."enum__courses_v_version_videos_provider" AS ENUM('youtube', 'vimeo');
  CREATE TYPE "public"."enum_projects_videos_provider" AS ENUM('youtube', 'vimeo');
  CREATE TYPE "public"."enum_projects_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__projects_v_version_videos_provider" AS ENUM('youtube', 'vimeo');
  CREATE TYPE "public"."enum__projects_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_student_stories_videos_provider" AS ENUM('youtube', 'vimeo');
  CREATE TYPE "public"."enum_student_stories_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__student_stories_v_version_videos_provider" AS ENUM('youtube', 'vimeo');
  CREATE TYPE "public"."enum__student_stories_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_testimonials_videos_provider" AS ENUM('youtube', 'vimeo');
  CREATE TYPE "public"."enum__testimonials_v_version_videos_provider" AS ENUM('youtube', 'vimeo');
  CREATE TABLE "courses_videos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"provider" "enum_courses_videos_provider" DEFAULT 'youtube',
  	"url" varchar,
  	"video_id" varchar,
  	"title" varchar,
  	"poster_id" integer,
  	"duration_sec" numeric,
  	"caption" varchar,
  	"featured" boolean DEFAULT false
  );
  
  CREATE TABLE "_courses_v_version_videos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"provider" "enum__courses_v_version_videos_provider" DEFAULT 'youtube',
  	"url" varchar,
  	"video_id" varchar,
  	"title" varchar,
  	"poster_id" integer,
  	"duration_sec" numeric,
  	"caption" varchar,
  	"featured" boolean DEFAULT false,
  	"_uuid" varchar
  );
  
  CREATE TABLE "projects_videos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"provider" "enum_projects_videos_provider" DEFAULT 'youtube',
  	"url" varchar,
  	"video_id" varchar,
  	"title" varchar,
  	"poster_id" integer,
  	"duration_sec" numeric,
  	"caption" varchar,
  	"featured" boolean DEFAULT false
  );
  
  CREATE TABLE "projects_gallery" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"caption" varchar
  );
  
  CREATE TABLE "projects" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"slug" varchar,
  	"slug_locked" boolean DEFAULT false,
  	"summary" varchar,
  	"client_name" varchar,
  	"project_date" timestamp(3) with time zone,
  	"cover_id" integer,
  	"body" jsonb,
  	"meta_title" varchar,
  	"meta_description" varchar,
  	"meta_image_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_projects_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "projects_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"courses_id" integer,
  	"people_id" integer
  );
  
  CREATE TABLE "_projects_v_version_videos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"provider" "enum__projects_v_version_videos_provider" DEFAULT 'youtube',
  	"url" varchar,
  	"video_id" varchar,
  	"title" varchar,
  	"poster_id" integer,
  	"duration_sec" numeric,
  	"caption" varchar,
  	"featured" boolean DEFAULT false,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_projects_v_version_gallery" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"caption" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_projects_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_title" varchar,
  	"version_slug" varchar,
  	"version_slug_locked" boolean DEFAULT false,
  	"version_summary" varchar,
  	"version_client_name" varchar,
  	"version_project_date" timestamp(3) with time zone,
  	"version_cover_id" integer,
  	"version_body" jsonb,
  	"version_meta_title" varchar,
  	"version_meta_description" varchar,
  	"version_meta_image_id" integer,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__projects_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "_projects_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"courses_id" integer,
  	"people_id" integer
  );
  
  CREATE TABLE "student_stories_videos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"provider" "enum_student_stories_videos_provider" DEFAULT 'youtube',
  	"url" varchar,
  	"video_id" varchar,
  	"title" varchar,
  	"poster_id" integer,
  	"duration_sec" numeric,
  	"caption" varchar,
  	"featured" boolean DEFAULT false
  );
  
  CREATE TABLE "student_stories_gallery" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"caption" varchar
  );
  
  CREATE TABLE "student_stories" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"slug" varchar,
  	"slug_locked" boolean DEFAULT false,
  	"student_name" varchar,
  	"student_id" integer,
  	"avatar_id" integer,
  	"course_id" integer,
  	"class_id" integer,
  	"outcome_headline" varchar,
  	"summary" varchar,
  	"body" jsonb,
  	"consent_confirmed" boolean DEFAULT false,
  	"consent_note" varchar,
  	"published_at" timestamp(3) with time zone,
  	"meta_title" varchar,
  	"meta_description" varchar,
  	"meta_image_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_student_stories_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_student_stories_v_version_videos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"provider" "enum__student_stories_v_version_videos_provider" DEFAULT 'youtube',
  	"url" varchar,
  	"video_id" varchar,
  	"title" varchar,
  	"poster_id" integer,
  	"duration_sec" numeric,
  	"caption" varchar,
  	"featured" boolean DEFAULT false,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_student_stories_v_version_gallery" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"caption" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_student_stories_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_title" varchar,
  	"version_slug" varchar,
  	"version_slug_locked" boolean DEFAULT false,
  	"version_student_name" varchar,
  	"version_student_id" integer,
  	"version_avatar_id" integer,
  	"version_course_id" integer,
  	"version_class_id" integer,
  	"version_outcome_headline" varchar,
  	"version_summary" varchar,
  	"version_body" jsonb,
  	"version_consent_confirmed" boolean DEFAULT false,
  	"version_consent_note" varchar,
  	"version_published_at" timestamp(3) with time zone,
  	"version_meta_title" varchar,
  	"version_meta_description" varchar,
  	"version_meta_image_id" integer,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__student_stories_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "testimonials_videos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"provider" "enum_testimonials_videos_provider" DEFAULT 'youtube',
  	"url" varchar,
  	"video_id" varchar,
  	"title" varchar,
  	"poster_id" integer,
  	"duration_sec" numeric,
  	"caption" varchar,
  	"featured" boolean DEFAULT false
  );
  
  CREATE TABLE "_testimonials_v_version_videos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"provider" "enum__testimonials_v_version_videos_provider" DEFAULT 'youtube',
  	"url" varchar,
  	"video_id" varchar,
  	"title" varchar,
  	"poster_id" integer,
  	"duration_sec" numeric,
  	"caption" varchar,
  	"featured" boolean DEFAULT false,
  	"_uuid" varchar
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "projects_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "student_stories_id" integer;
  ALTER TABLE "courses_videos" ADD CONSTRAINT "courses_videos_poster_id_media_id_fk" FOREIGN KEY ("poster_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "courses_videos" ADD CONSTRAINT "courses_videos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_courses_v_version_videos" ADD CONSTRAINT "_courses_v_version_videos_poster_id_media_id_fk" FOREIGN KEY ("poster_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_courses_v_version_videos" ADD CONSTRAINT "_courses_v_version_videos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_courses_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "projects_videos" ADD CONSTRAINT "projects_videos_poster_id_media_id_fk" FOREIGN KEY ("poster_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "projects_videos" ADD CONSTRAINT "projects_videos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "projects_gallery" ADD CONSTRAINT "projects_gallery_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "projects_gallery" ADD CONSTRAINT "projects_gallery_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "projects" ADD CONSTRAINT "projects_cover_id_media_id_fk" FOREIGN KEY ("cover_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "projects" ADD CONSTRAINT "projects_meta_image_id_media_id_fk" FOREIGN KEY ("meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "projects_rels" ADD CONSTRAINT "projects_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "projects_rels" ADD CONSTRAINT "projects_rels_courses_fk" FOREIGN KEY ("courses_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "projects_rels" ADD CONSTRAINT "projects_rels_people_fk" FOREIGN KEY ("people_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_projects_v_version_videos" ADD CONSTRAINT "_projects_v_version_videos_poster_id_media_id_fk" FOREIGN KEY ("poster_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_projects_v_version_videos" ADD CONSTRAINT "_projects_v_version_videos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_projects_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_projects_v_version_gallery" ADD CONSTRAINT "_projects_v_version_gallery_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_projects_v_version_gallery" ADD CONSTRAINT "_projects_v_version_gallery_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_projects_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_projects_v" ADD CONSTRAINT "_projects_v_parent_id_projects_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_projects_v" ADD CONSTRAINT "_projects_v_version_cover_id_media_id_fk" FOREIGN KEY ("version_cover_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_projects_v" ADD CONSTRAINT "_projects_v_version_meta_image_id_media_id_fk" FOREIGN KEY ("version_meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_projects_v_rels" ADD CONSTRAINT "_projects_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_projects_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_projects_v_rels" ADD CONSTRAINT "_projects_v_rels_courses_fk" FOREIGN KEY ("courses_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_projects_v_rels" ADD CONSTRAINT "_projects_v_rels_people_fk" FOREIGN KEY ("people_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "student_stories_videos" ADD CONSTRAINT "student_stories_videos_poster_id_media_id_fk" FOREIGN KEY ("poster_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "student_stories_videos" ADD CONSTRAINT "student_stories_videos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."student_stories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "student_stories_gallery" ADD CONSTRAINT "student_stories_gallery_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "student_stories_gallery" ADD CONSTRAINT "student_stories_gallery_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."student_stories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "student_stories" ADD CONSTRAINT "student_stories_student_id_people_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "student_stories" ADD CONSTRAINT "student_stories_avatar_id_media_id_fk" FOREIGN KEY ("avatar_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "student_stories" ADD CONSTRAINT "student_stories_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "student_stories" ADD CONSTRAINT "student_stories_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "student_stories" ADD CONSTRAINT "student_stories_meta_image_id_media_id_fk" FOREIGN KEY ("meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_student_stories_v_version_videos" ADD CONSTRAINT "_student_stories_v_version_videos_poster_id_media_id_fk" FOREIGN KEY ("poster_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_student_stories_v_version_videos" ADD CONSTRAINT "_student_stories_v_version_videos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_student_stories_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_student_stories_v_version_gallery" ADD CONSTRAINT "_student_stories_v_version_gallery_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_student_stories_v_version_gallery" ADD CONSTRAINT "_student_stories_v_version_gallery_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_student_stories_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_student_stories_v" ADD CONSTRAINT "_student_stories_v_parent_id_student_stories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."student_stories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_student_stories_v" ADD CONSTRAINT "_student_stories_v_version_student_id_people_id_fk" FOREIGN KEY ("version_student_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_student_stories_v" ADD CONSTRAINT "_student_stories_v_version_avatar_id_media_id_fk" FOREIGN KEY ("version_avatar_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_student_stories_v" ADD CONSTRAINT "_student_stories_v_version_course_id_courses_id_fk" FOREIGN KEY ("version_course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_student_stories_v" ADD CONSTRAINT "_student_stories_v_version_class_id_classes_id_fk" FOREIGN KEY ("version_class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_student_stories_v" ADD CONSTRAINT "_student_stories_v_version_meta_image_id_media_id_fk" FOREIGN KEY ("version_meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "testimonials_videos" ADD CONSTRAINT "testimonials_videos_poster_id_media_id_fk" FOREIGN KEY ("poster_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "testimonials_videos" ADD CONSTRAINT "testimonials_videos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."testimonials"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_testimonials_v_version_videos" ADD CONSTRAINT "_testimonials_v_version_videos_poster_id_media_id_fk" FOREIGN KEY ("poster_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_testimonials_v_version_videos" ADD CONSTRAINT "_testimonials_v_version_videos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_testimonials_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "courses_videos_order_idx" ON "courses_videos" USING btree ("_order");
  CREATE INDEX "courses_videos_parent_id_idx" ON "courses_videos" USING btree ("_parent_id");
  CREATE INDEX "courses_videos_poster_idx" ON "courses_videos" USING btree ("poster_id");
  CREATE INDEX "_courses_v_version_videos_order_idx" ON "_courses_v_version_videos" USING btree ("_order");
  CREATE INDEX "_courses_v_version_videos_parent_id_idx" ON "_courses_v_version_videos" USING btree ("_parent_id");
  CREATE INDEX "_courses_v_version_videos_poster_idx" ON "_courses_v_version_videos" USING btree ("poster_id");
  CREATE INDEX "projects_videos_order_idx" ON "projects_videos" USING btree ("_order");
  CREATE INDEX "projects_videos_parent_id_idx" ON "projects_videos" USING btree ("_parent_id");
  CREATE INDEX "projects_videos_poster_idx" ON "projects_videos" USING btree ("poster_id");
  CREATE INDEX "projects_gallery_order_idx" ON "projects_gallery" USING btree ("_order");
  CREATE INDEX "projects_gallery_parent_id_idx" ON "projects_gallery" USING btree ("_parent_id");
  CREATE INDEX "projects_gallery_image_idx" ON "projects_gallery" USING btree ("image_id");
  CREATE UNIQUE INDEX "projects_slug_idx" ON "projects" USING btree ("slug");
  CREATE INDEX "projects_project_date_idx" ON "projects" USING btree ("project_date");
  CREATE INDEX "projects_cover_idx" ON "projects" USING btree ("cover_id");
  CREATE INDEX "projects_meta_meta_image_idx" ON "projects" USING btree ("meta_image_id");
  CREATE INDEX "projects_updated_at_idx" ON "projects" USING btree ("updated_at");
  CREATE INDEX "projects_created_at_idx" ON "projects" USING btree ("created_at");
  CREATE INDEX "projects__status_idx" ON "projects" USING btree ("_status");
  CREATE INDEX "projects_rels_order_idx" ON "projects_rels" USING btree ("order");
  CREATE INDEX "projects_rels_parent_idx" ON "projects_rels" USING btree ("parent_id");
  CREATE INDEX "projects_rels_path_idx" ON "projects_rels" USING btree ("path");
  CREATE INDEX "projects_rels_courses_id_idx" ON "projects_rels" USING btree ("courses_id");
  CREATE INDEX "projects_rels_people_id_idx" ON "projects_rels" USING btree ("people_id");
  CREATE INDEX "_projects_v_version_videos_order_idx" ON "_projects_v_version_videos" USING btree ("_order");
  CREATE INDEX "_projects_v_version_videos_parent_id_idx" ON "_projects_v_version_videos" USING btree ("_parent_id");
  CREATE INDEX "_projects_v_version_videos_poster_idx" ON "_projects_v_version_videos" USING btree ("poster_id");
  CREATE INDEX "_projects_v_version_gallery_order_idx" ON "_projects_v_version_gallery" USING btree ("_order");
  CREATE INDEX "_projects_v_version_gallery_parent_id_idx" ON "_projects_v_version_gallery" USING btree ("_parent_id");
  CREATE INDEX "_projects_v_version_gallery_image_idx" ON "_projects_v_version_gallery" USING btree ("image_id");
  CREATE INDEX "_projects_v_parent_idx" ON "_projects_v" USING btree ("parent_id");
  CREATE INDEX "_projects_v_version_version_slug_idx" ON "_projects_v" USING btree ("version_slug");
  CREATE INDEX "_projects_v_version_version_project_date_idx" ON "_projects_v" USING btree ("version_project_date");
  CREATE INDEX "_projects_v_version_version_cover_idx" ON "_projects_v" USING btree ("version_cover_id");
  CREATE INDEX "_projects_v_version_meta_version_meta_image_idx" ON "_projects_v" USING btree ("version_meta_image_id");
  CREATE INDEX "_projects_v_version_version_updated_at_idx" ON "_projects_v" USING btree ("version_updated_at");
  CREATE INDEX "_projects_v_version_version_created_at_idx" ON "_projects_v" USING btree ("version_created_at");
  CREATE INDEX "_projects_v_version_version__status_idx" ON "_projects_v" USING btree ("version__status");
  CREATE INDEX "_projects_v_created_at_idx" ON "_projects_v" USING btree ("created_at");
  CREATE INDEX "_projects_v_updated_at_idx" ON "_projects_v" USING btree ("updated_at");
  CREATE INDEX "_projects_v_latest_idx" ON "_projects_v" USING btree ("latest");
  CREATE INDEX "_projects_v_rels_order_idx" ON "_projects_v_rels" USING btree ("order");
  CREATE INDEX "_projects_v_rels_parent_idx" ON "_projects_v_rels" USING btree ("parent_id");
  CREATE INDEX "_projects_v_rels_path_idx" ON "_projects_v_rels" USING btree ("path");
  CREATE INDEX "_projects_v_rels_courses_id_idx" ON "_projects_v_rels" USING btree ("courses_id");
  CREATE INDEX "_projects_v_rels_people_id_idx" ON "_projects_v_rels" USING btree ("people_id");
  CREATE INDEX "student_stories_videos_order_idx" ON "student_stories_videos" USING btree ("_order");
  CREATE INDEX "student_stories_videos_parent_id_idx" ON "student_stories_videos" USING btree ("_parent_id");
  CREATE INDEX "student_stories_videos_poster_idx" ON "student_stories_videos" USING btree ("poster_id");
  CREATE INDEX "student_stories_gallery_order_idx" ON "student_stories_gallery" USING btree ("_order");
  CREATE INDEX "student_stories_gallery_parent_id_idx" ON "student_stories_gallery" USING btree ("_parent_id");
  CREATE INDEX "student_stories_gallery_image_idx" ON "student_stories_gallery" USING btree ("image_id");
  CREATE UNIQUE INDEX "student_stories_slug_idx" ON "student_stories" USING btree ("slug");
  CREATE INDEX "student_stories_student_idx" ON "student_stories" USING btree ("student_id");
  CREATE INDEX "student_stories_avatar_idx" ON "student_stories" USING btree ("avatar_id");
  CREATE INDEX "student_stories_course_idx" ON "student_stories" USING btree ("course_id");
  CREATE INDEX "student_stories_class_idx" ON "student_stories" USING btree ("class_id");
  CREATE INDEX "student_stories_published_at_idx" ON "student_stories" USING btree ("published_at");
  CREATE INDEX "student_stories_meta_meta_image_idx" ON "student_stories" USING btree ("meta_image_id");
  CREATE INDEX "student_stories_updated_at_idx" ON "student_stories" USING btree ("updated_at");
  CREATE INDEX "student_stories_created_at_idx" ON "student_stories" USING btree ("created_at");
  CREATE INDEX "student_stories__status_idx" ON "student_stories" USING btree ("_status");
  CREATE INDEX "_student_stories_v_version_videos_order_idx" ON "_student_stories_v_version_videos" USING btree ("_order");
  CREATE INDEX "_student_stories_v_version_videos_parent_id_idx" ON "_student_stories_v_version_videos" USING btree ("_parent_id");
  CREATE INDEX "_student_stories_v_version_videos_poster_idx" ON "_student_stories_v_version_videos" USING btree ("poster_id");
  CREATE INDEX "_student_stories_v_version_gallery_order_idx" ON "_student_stories_v_version_gallery" USING btree ("_order");
  CREATE INDEX "_student_stories_v_version_gallery_parent_id_idx" ON "_student_stories_v_version_gallery" USING btree ("_parent_id");
  CREATE INDEX "_student_stories_v_version_gallery_image_idx" ON "_student_stories_v_version_gallery" USING btree ("image_id");
  CREATE INDEX "_student_stories_v_parent_idx" ON "_student_stories_v" USING btree ("parent_id");
  CREATE INDEX "_student_stories_v_version_version_slug_idx" ON "_student_stories_v" USING btree ("version_slug");
  CREATE INDEX "_student_stories_v_version_version_student_idx" ON "_student_stories_v" USING btree ("version_student_id");
  CREATE INDEX "_student_stories_v_version_version_avatar_idx" ON "_student_stories_v" USING btree ("version_avatar_id");
  CREATE INDEX "_student_stories_v_version_version_course_idx" ON "_student_stories_v" USING btree ("version_course_id");
  CREATE INDEX "_student_stories_v_version_version_class_idx" ON "_student_stories_v" USING btree ("version_class_id");
  CREATE INDEX "_student_stories_v_version_version_published_at_idx" ON "_student_stories_v" USING btree ("version_published_at");
  CREATE INDEX "_student_stories_v_version_meta_version_meta_image_idx" ON "_student_stories_v" USING btree ("version_meta_image_id");
  CREATE INDEX "_student_stories_v_version_version_updated_at_idx" ON "_student_stories_v" USING btree ("version_updated_at");
  CREATE INDEX "_student_stories_v_version_version_created_at_idx" ON "_student_stories_v" USING btree ("version_created_at");
  CREATE INDEX "_student_stories_v_version_version__status_idx" ON "_student_stories_v" USING btree ("version__status");
  CREATE INDEX "_student_stories_v_created_at_idx" ON "_student_stories_v" USING btree ("created_at");
  CREATE INDEX "_student_stories_v_updated_at_idx" ON "_student_stories_v" USING btree ("updated_at");
  CREATE INDEX "_student_stories_v_latest_idx" ON "_student_stories_v" USING btree ("latest");
  CREATE INDEX "testimonials_videos_order_idx" ON "testimonials_videos" USING btree ("_order");
  CREATE INDEX "testimonials_videos_parent_id_idx" ON "testimonials_videos" USING btree ("_parent_id");
  CREATE INDEX "testimonials_videos_poster_idx" ON "testimonials_videos" USING btree ("poster_id");
  CREATE INDEX "_testimonials_v_version_videos_order_idx" ON "_testimonials_v_version_videos" USING btree ("_order");
  CREATE INDEX "_testimonials_v_version_videos_parent_id_idx" ON "_testimonials_v_version_videos" USING btree ("_parent_id");
  CREATE INDEX "_testimonials_v_version_videos_poster_idx" ON "_testimonials_v_version_videos" USING btree ("poster_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_projects_fk" FOREIGN KEY ("projects_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_student_stories_fk" FOREIGN KEY ("student_stories_id") REFERENCES "public"."student_stories"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_projects_id_idx" ON "payload_locked_documents_rels" USING btree ("projects_id");
  CREATE INDEX "payload_locked_documents_rels_student_stories_id_idx" ON "payload_locked_documents_rels" USING btree ("student_stories_id");
  INSERT INTO "testimonials_videos" ("_order", "_parent_id", "id", "provider", "url", "video_id", "title", "featured")
  SELECT
  	1,
  	t."id",
  	'migrated-' || t."id"::text,
  	CASE
  		WHEN t."video_url" ~* 'vimeo\.com' THEN 'vimeo'::"enum_testimonials_videos_provider"
  		ELSE 'youtube'::"enum_testimonials_videos_provider"
  	END,
  	trim(t."video_url"),
  	COALESCE(
  		substring(t."video_url" FROM '(?:youtu\.be/|youtube(?:-nocookie)?\.com/(?:watch\?[^ ]*v=|shorts/|embed/|live/))([A-Za-z0-9_-]{11})'),
  		substring(t."video_url" FROM 'vimeo\.com/(?:video/|channels/[^/]+/|groups/[^/]+/videos/)?([0-9]{6,12})')
  	),
  	COALESCE(NULLIF(trim(t."author_name"), ''), 'Video cảm nhận học viên'),
  	true
  FROM "testimonials" t
  WHERE t."video_url" IS NOT NULL AND trim(t."video_url") <> '';
  INSERT INTO "_testimonials_v_version_videos" ("_order", "_parent_id", "provider", "url", "video_id", "title", "featured", "_uuid")
  SELECT
  	1,
  	v."id",
  	CASE
  		WHEN v."version_video_url" ~* 'vimeo\.com' THEN 'vimeo'::"enum__testimonials_v_version_videos_provider"
  		ELSE 'youtube'::"enum__testimonials_v_version_videos_provider"
  	END,
  	trim(v."version_video_url"),
  	COALESCE(
  		substring(v."version_video_url" FROM '(?:youtu\.be/|youtube(?:-nocookie)?\.com/(?:watch\?[^ ]*v=|shorts/|embed/|live/))([A-Za-z0-9_-]{11})'),
  		substring(v."version_video_url" FROM 'vimeo\.com/(?:video/|channels/[^/]+/|groups/[^/]+/videos/)?([0-9]{6,12})')
  	),
  	COALESCE(NULLIF(trim(v."version_author_name"), ''), 'Video cảm nhận học viên'),
  	true,
  	'migrated-v-' || v."id"::text
  FROM "_testimonials_v" v
  WHERE v."version_video_url" IS NOT NULL AND trim(v."version_video_url") <> '';
  ALTER TABLE "testimonials" DROP COLUMN "video_url";
  ALTER TABLE "_testimonials_v" DROP COLUMN "version_video_url";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "testimonials" ADD COLUMN "video_url" varchar;
  ALTER TABLE "_testimonials_v" ADD COLUMN "version_video_url" varchar;
  UPDATE "testimonials" t
  SET "video_url" = v."url"
  FROM (
  	SELECT DISTINCT ON ("_parent_id") "_parent_id", "url"
  	FROM "testimonials_videos"
  	ORDER BY "_parent_id", "_order" ASC
  ) v
  WHERE t."id" = v."_parent_id";
  UPDATE "_testimonials_v" tv
  SET "version_video_url" = v."url"
  FROM (
  	SELECT DISTINCT ON ("_parent_id") "_parent_id", "url"
  	FROM "_testimonials_v_version_videos"
  	ORDER BY "_parent_id", "_order" ASC
  ) v
  WHERE tv."id" = v."_parent_id";
  ALTER TABLE "courses_videos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_courses_v_version_videos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "projects_videos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "projects_gallery" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "projects" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "projects_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_projects_v_version_videos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_projects_v_version_gallery" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_projects_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_projects_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "student_stories_videos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "student_stories_gallery" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "student_stories" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_student_stories_v_version_videos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_student_stories_v_version_gallery" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_student_stories_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "testimonials_videos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_testimonials_v_version_videos" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "courses_videos" CASCADE;
  DROP TABLE "_courses_v_version_videos" CASCADE;
  DROP TABLE "projects_videos" CASCADE;
  DROP TABLE "projects_gallery" CASCADE;
  DROP TABLE "projects" CASCADE;
  DROP TABLE "projects_rels" CASCADE;
  DROP TABLE "_projects_v_version_videos" CASCADE;
  DROP TABLE "_projects_v_version_gallery" CASCADE;
  DROP TABLE "_projects_v" CASCADE;
  DROP TABLE "_projects_v_rels" CASCADE;
  DROP TABLE "student_stories_videos" CASCADE;
  DROP TABLE "student_stories_gallery" CASCADE;
  DROP TABLE "student_stories" CASCADE;
  DROP TABLE "_student_stories_v_version_videos" CASCADE;
  DROP TABLE "_student_stories_v_version_gallery" CASCADE;
  DROP TABLE "_student_stories_v" CASCADE;
  DROP TABLE "testimonials_videos" CASCADE;
  DROP TABLE "_testimonials_v_version_videos" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_projects_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_student_stories_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_projects_id_idx";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_student_stories_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "projects_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "student_stories_id";
  DROP TYPE "public"."enum_courses_videos_provider";
  DROP TYPE "public"."enum__courses_v_version_videos_provider";
  DROP TYPE "public"."enum_projects_videos_provider";
  DROP TYPE "public"."enum_projects_status";
  DROP TYPE "public"."enum__projects_v_version_videos_provider";
  DROP TYPE "public"."enum__projects_v_version_status";
  DROP TYPE "public"."enum_student_stories_videos_provider";
  DROP TYPE "public"."enum_student_stories_status";
  DROP TYPE "public"."enum__student_stories_v_version_videos_provider";
  DROP TYPE "public"."enum__student_stories_v_version_status";
  DROP TYPE "public"."enum_testimonials_videos_provider";
  DROP TYPE "public"."enum__testimonials_v_version_videos_provider";`)
}
