import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_posts_videos_provider" AS ENUM('youtube', 'vimeo');
  CREATE TYPE "public"."enum__posts_v_version_videos_provider" AS ENUM('youtube', 'vimeo');
  CREATE TABLE "posts_videos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"provider" "enum_posts_videos_provider" DEFAULT 'youtube',
  	"url" varchar,
  	"video_id" varchar,
  	"title" varchar,
  	"poster_id" integer,
  	"duration_sec" numeric,
  	"caption" varchar,
  	"featured" boolean DEFAULT false
  );
  
  CREATE TABLE "_posts_v_version_videos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"provider" "enum__posts_v_version_videos_provider" DEFAULT 'youtube',
  	"url" varchar,
  	"video_id" varchar,
  	"title" varchar,
  	"poster_id" integer,
  	"duration_sec" numeric,
  	"caption" varchar,
  	"featured" boolean DEFAULT false,
  	"_uuid" varchar
  );
  
  ALTER TABLE "posts_videos" ADD CONSTRAINT "posts_videos_poster_id_media_id_fk" FOREIGN KEY ("poster_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "posts_videos" ADD CONSTRAINT "posts_videos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_posts_v_version_videos" ADD CONSTRAINT "_posts_v_version_videos_poster_id_media_id_fk" FOREIGN KEY ("poster_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_posts_v_version_videos" ADD CONSTRAINT "_posts_v_version_videos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_posts_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "posts_videos_order_idx" ON "posts_videos" USING btree ("_order");
  CREATE INDEX "posts_videos_parent_id_idx" ON "posts_videos" USING btree ("_parent_id");
  CREATE INDEX "posts_videos_poster_idx" ON "posts_videos" USING btree ("poster_id");
  CREATE INDEX "_posts_v_version_videos_order_idx" ON "_posts_v_version_videos" USING btree ("_order");
  CREATE INDEX "_posts_v_version_videos_parent_id_idx" ON "_posts_v_version_videos" USING btree ("_parent_id");
  CREATE INDEX "_posts_v_version_videos_poster_idx" ON "_posts_v_version_videos" USING btree ("poster_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "posts_videos" CASCADE;
  DROP TABLE "_posts_v_version_videos" CASCADE;
  DROP TYPE "public"."enum_posts_videos_provider";
  DROP TYPE "public"."enum__posts_v_version_videos_provider";`)
}
