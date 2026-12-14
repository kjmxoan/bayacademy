import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "background_videos" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"alt" varchar NOT NULL,
  	"duration_seconds" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric
  );
  
  ALTER TABLE "placement_items" ADD COLUMN "background_video_id" integer;
  ALTER TABLE "placement_items" ADD COLUMN "background_video_mobile_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "background_videos_id" integer;
  CREATE INDEX "background_videos_updated_at_idx" ON "background_videos" USING btree ("updated_at");
  CREATE INDEX "background_videos_created_at_idx" ON "background_videos" USING btree ("created_at");
  CREATE UNIQUE INDEX "background_videos_filename_idx" ON "background_videos" USING btree ("filename");
  ALTER TABLE "placement_items" ADD CONSTRAINT "placement_items_background_video_id_background_videos_id_fk" FOREIGN KEY ("background_video_id") REFERENCES "public"."background_videos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "placement_items" ADD CONSTRAINT "placement_items_background_video_mobile_id_backgrou_c05c9bb1_fk" FOREIGN KEY ("background_video_mobile_id") REFERENCES "public"."background_videos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_background_videos_fk" FOREIGN KEY ("background_videos_id") REFERENCES "public"."background_videos"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "placement_items_background_video_idx" ON "placement_items" USING btree ("background_video_id");
  CREATE INDEX "placement_items_background_video_mobile_idx" ON "placement_items" USING btree ("background_video_mobile_id");
  CREATE INDEX "payload_locked_documents_rels_background_videos_id_idx" ON "payload_locked_documents_rels" USING btree ("background_videos_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "background_videos" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "background_videos" CASCADE;
  ALTER TABLE "placement_items" DROP CONSTRAINT "placement_items_background_video_id_background_videos_id_fk";
  
  ALTER TABLE "placement_items" DROP CONSTRAINT "placement_items_background_video_mobile_id_backgrou_c05c9bb1_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_background_videos_fk";
  
  DROP INDEX "placement_items_background_video_idx";
  DROP INDEX "placement_items_background_video_mobile_idx";
  DROP INDEX "payload_locked_documents_rels_background_videos_id_idx";
  ALTER TABLE "placement_items" DROP COLUMN "background_video_id";
  ALTER TABLE "placement_items" DROP COLUMN "background_video_mobile_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "background_videos_id";`)
}
