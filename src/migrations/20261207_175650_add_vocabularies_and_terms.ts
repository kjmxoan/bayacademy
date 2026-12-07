import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_vocabularies_applies_to" AS ENUM('courses', 'posts', 'projects', 'services', 'products');
  CREATE TABLE "posts_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"terms_id" integer
  );
  
  CREATE TABLE "_posts_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"terms_id" integer
  );
  
  CREATE TABLE "services_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"terms_id" integer
  );
  
  CREATE TABLE "_services_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"terms_id" integer
  );
  
  CREATE TABLE "vocabularies_applies_to" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_vocabularies_applies_to",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "vocabularies" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"key" varchar NOT NULL,
  	"hierarchical" boolean DEFAULT true NOT NULL,
  	"multiple" boolean DEFAULT true NOT NULL,
  	"visible" boolean DEFAULT true NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "terms" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"vocabulary_id" integer NOT NULL,
  	"name" varchar NOT NULL,
  	"slug" varchar NOT NULL,
  	"slug_locked" boolean DEFAULT false,
  	"parent_id" integer,
  	"order" numeric DEFAULT 0,
  	"visible" boolean DEFAULT true NOT NULL,
  	"description" varchar,
  	"icon" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "courses_rels" ADD COLUMN "terms_id" integer;
  ALTER TABLE "_courses_v_rels" ADD COLUMN "terms_id" integer;
  ALTER TABLE "projects_rels" ADD COLUMN "terms_id" integer;
  ALTER TABLE "_projects_v_rels" ADD COLUMN "terms_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "vocabularies_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "terms_id" integer;
  ALTER TABLE "posts_rels" ADD CONSTRAINT "posts_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "posts_rels" ADD CONSTRAINT "posts_rels_terms_fk" FOREIGN KEY ("terms_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_posts_v_rels" ADD CONSTRAINT "_posts_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_posts_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_posts_v_rels" ADD CONSTRAINT "_posts_v_rels_terms_fk" FOREIGN KEY ("terms_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "services_rels" ADD CONSTRAINT "services_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."services"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "services_rels" ADD CONSTRAINT "services_rels_terms_fk" FOREIGN KEY ("terms_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_services_v_rels" ADD CONSTRAINT "_services_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_services_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_services_v_rels" ADD CONSTRAINT "_services_v_rels_terms_fk" FOREIGN KEY ("terms_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "vocabularies_applies_to" ADD CONSTRAINT "vocabularies_applies_to_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."vocabularies"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "terms" ADD CONSTRAINT "terms_vocabulary_id_vocabularies_id_fk" FOREIGN KEY ("vocabulary_id") REFERENCES "public"."vocabularies"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "terms" ADD CONSTRAINT "terms_parent_id_terms_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."terms"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "posts_rels_order_idx" ON "posts_rels" USING btree ("order");
  CREATE INDEX "posts_rels_parent_idx" ON "posts_rels" USING btree ("parent_id");
  CREATE INDEX "posts_rels_path_idx" ON "posts_rels" USING btree ("path");
  CREATE INDEX "posts_rels_terms_id_idx" ON "posts_rels" USING btree ("terms_id");
  CREATE INDEX "_posts_v_rels_order_idx" ON "_posts_v_rels" USING btree ("order");
  CREATE INDEX "_posts_v_rels_parent_idx" ON "_posts_v_rels" USING btree ("parent_id");
  CREATE INDEX "_posts_v_rels_path_idx" ON "_posts_v_rels" USING btree ("path");
  CREATE INDEX "_posts_v_rels_terms_id_idx" ON "_posts_v_rels" USING btree ("terms_id");
  CREATE INDEX "services_rels_order_idx" ON "services_rels" USING btree ("order");
  CREATE INDEX "services_rels_parent_idx" ON "services_rels" USING btree ("parent_id");
  CREATE INDEX "services_rels_path_idx" ON "services_rels" USING btree ("path");
  CREATE INDEX "services_rels_terms_id_idx" ON "services_rels" USING btree ("terms_id");
  CREATE INDEX "_services_v_rels_order_idx" ON "_services_v_rels" USING btree ("order");
  CREATE INDEX "_services_v_rels_parent_idx" ON "_services_v_rels" USING btree ("parent_id");
  CREATE INDEX "_services_v_rels_path_idx" ON "_services_v_rels" USING btree ("path");
  CREATE INDEX "_services_v_rels_terms_id_idx" ON "_services_v_rels" USING btree ("terms_id");
  CREATE INDEX "vocabularies_applies_to_order_idx" ON "vocabularies_applies_to" USING btree ("order");
  CREATE INDEX "vocabularies_applies_to_parent_idx" ON "vocabularies_applies_to" USING btree ("parent_id");
  CREATE UNIQUE INDEX "vocabularies_key_idx" ON "vocabularies" USING btree ("key");
  CREATE INDEX "vocabularies_updated_at_idx" ON "vocabularies" USING btree ("updated_at");
  CREATE INDEX "vocabularies_created_at_idx" ON "vocabularies" USING btree ("created_at");
  CREATE INDEX "terms_vocabulary_idx" ON "terms" USING btree ("vocabulary_id");
  CREATE INDEX "terms_slug_idx" ON "terms" USING btree ("slug");
  CREATE UNIQUE INDEX "terms_vocabulary_slug_unique_idx" ON "terms" USING btree ("vocabulary_id", "slug");
  CREATE INDEX "terms_parent_idx" ON "terms" USING btree ("parent_id");
  CREATE INDEX "terms_updated_at_idx" ON "terms" USING btree ("updated_at");
  CREATE INDEX "terms_created_at_idx" ON "terms" USING btree ("created_at");
  ALTER TABLE "courses_rels" ADD CONSTRAINT "courses_rels_terms_fk" FOREIGN KEY ("terms_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_courses_v_rels" ADD CONSTRAINT "_courses_v_rels_terms_fk" FOREIGN KEY ("terms_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "projects_rels" ADD CONSTRAINT "projects_rels_terms_fk" FOREIGN KEY ("terms_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_projects_v_rels" ADD CONSTRAINT "_projects_v_rels_terms_fk" FOREIGN KEY ("terms_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_vocabularies_fk" FOREIGN KEY ("vocabularies_id") REFERENCES "public"."vocabularies"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_terms_fk" FOREIGN KEY ("terms_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "courses_rels_terms_id_idx" ON "courses_rels" USING btree ("terms_id");
  CREATE INDEX "_courses_v_rels_terms_id_idx" ON "_courses_v_rels" USING btree ("terms_id");
  CREATE INDEX "projects_rels_terms_id_idx" ON "projects_rels" USING btree ("terms_id");
  CREATE INDEX "_projects_v_rels_terms_id_idx" ON "_projects_v_rels" USING btree ("terms_id");
  CREATE INDEX "payload_locked_documents_rels_vocabularies_id_idx" ON "payload_locked_documents_rels" USING btree ("vocabularies_id");
  CREATE INDEX "payload_locked_documents_rels_terms_id_idx" ON "payload_locked_documents_rels" USING btree ("terms_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "posts_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_posts_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "services_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_services_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "vocabularies_applies_to" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "vocabularies" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "terms" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "posts_rels" CASCADE;
  DROP TABLE "_posts_v_rels" CASCADE;
  DROP TABLE "services_rels" CASCADE;
  DROP TABLE "_services_v_rels" CASCADE;
  DROP TABLE "vocabularies_applies_to" CASCADE;
  DROP TABLE "vocabularies" CASCADE;
  DROP TABLE "terms" CASCADE;
  ALTER TABLE "courses_rels" DROP CONSTRAINT IF EXISTS "courses_rels_terms_fk";
  ALTER TABLE "_courses_v_rels" DROP CONSTRAINT IF EXISTS "_courses_v_rels_terms_fk";
  ALTER TABLE "projects_rels" DROP CONSTRAINT IF EXISTS "projects_rels_terms_fk";
  ALTER TABLE "_projects_v_rels" DROP CONSTRAINT IF EXISTS "_projects_v_rels_terms_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_vocabularies_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_terms_fk";
  DROP INDEX IF EXISTS "courses_rels_terms_id_idx";
  DROP INDEX IF EXISTS "_courses_v_rels_terms_id_idx";
  DROP INDEX IF EXISTS "projects_rels_terms_id_idx";
  DROP INDEX IF EXISTS "_projects_v_rels_terms_id_idx";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_vocabularies_id_idx";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_terms_id_idx";
  ALTER TABLE "courses_rels" DROP COLUMN "terms_id";
  ALTER TABLE "_courses_v_rels" DROP COLUMN "terms_id";
  ALTER TABLE "projects_rels" DROP COLUMN "terms_id";
  ALTER TABLE "_projects_v_rels" DROP COLUMN "terms_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "vocabularies_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "terms_id";
  DROP TYPE "public"."enum_vocabularies_applies_to";`)
}
