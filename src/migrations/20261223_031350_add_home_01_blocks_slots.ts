import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function ensureHome01Slots(db: MigrateUpArgs['db']): Promise<void> {
  await db.execute(sql`
  INSERT INTO "slots" (
    "key",
    "label",
    "enabled",
    "mode",
    "limit",
    "empty_behavior",
    "title",
    "display_order",
    "campaign_config_eyebrow",
    "campaign_config_secondary_cta_label",
    "campaign_config_secondary_cta_href",
    "campaign_config_footnote"
  )
  VALUES (
    'home.campaign',
    'Trang chủ — Tuyển sinh chứng chỉ',
    false,
    'manual',
    2,
    'hide',
    'Chứng chỉ điều khiển UAV',
    3,
    'Đang tuyển sinh',
    'So sánh các hạng',
    '/courses/?linh-vuc=chung-chi-uav',
    'Sát hạch theo quy định hiện hành, chứng chỉ do đơn vị có thẩm quyền cấp.'
  )
  ON CONFLICT ("key") DO NOTHING;

  INSERT INTO "slots_allowed_types" ("order", "parent_id", "value")
  SELECT 1, s."id", 'courses'::"enum_slots_allowed_types"
  FROM "slots" s
  WHERE s."key" = 'home.campaign'
    AND NOT EXISTS (
      SELECT 1 FROM "slots_allowed_types" sat
      WHERE sat."parent_id" = s."id" AND sat."value" = 'courses'::"enum_slots_allowed_types"
    );

  INSERT INTO "slots" (
    "key",
    "label",
    "enabled",
    "mode",
    "limit",
    "empty_behavior",
    "title",
    "display_order"
  )
  VALUES (
    'home.explore',
    'Trang chủ — Khám phá',
    false,
    'manual',
    4,
    'hide',
    'Khám phá thế giới UAV cùng BAY',
    6
  )
  ON CONFLICT ("key") DO NOTHING;

  INSERT INTO "slots_allowed_types" ("order", "parent_id", "value")
  SELECT v."ord", s."id", v."val"::"enum_slots_allowed_types"
  FROM "slots" s
  CROSS JOIN (VALUES (1, 'courses'), (2, 'projects'), (3, 'posts'), (4, 'pages')) AS v("ord", "val")
  WHERE s."key" = 'home.explore'
    AND NOT EXISTS (
      SELECT 1 FROM "slots_allowed_types" sat
      WHERE sat."parent_id" = s."id" AND sat."value" = v."val"::"enum_slots_allowed_types"
    );

  INSERT INTO "slots" (
    "key",
    "label",
    "enabled",
    "mode",
    "limit",
    "empty_behavior",
    "title",
    "display_order"
  )
  VALUES (
    'home.proof',
    'Trang chủ — Bay thật. Người thật.',
    false,
    'manual',
    2,
    'hide',
    'Bay thật. Người thật.',
    10
  )
  ON CONFLICT ("key") DO NOTHING;

  INSERT INTO "slots_allowed_types" ("order", "parent_id", "value")
  SELECT v."ord", s."id", v."val"::"enum_slots_allowed_types"
  FROM "slots" s
  CROSS JOIN (VALUES (1, 'student-stories'), (2, 'people')) AS v("ord", "val")
  WHERE s."key" = 'home.proof'
    AND NOT EXISTS (
      SELECT 1 FROM "slots_allowed_types" sat
      WHERE sat."parent_id" = s."id" AND sat."value" = v."val"::"enum_slots_allowed_types"
    );`)
}

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "slots_explore_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"title" varchar,
  	"description" varchar,
  	"href" varchar
  );
  
  CREATE TABLE "slots_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"courses_id" integer
  );
  
  ALTER TABLE "slots" ADD COLUMN "display_order" numeric;
  ALTER TABLE "slots" ADD COLUMN "campaign_config_eyebrow" varchar DEFAULT 'Đang tuyển sinh';
  ALTER TABLE "slots" ADD COLUMN "campaign_config_secondary_cta_label" varchar DEFAULT 'So sánh các hạng';
  ALTER TABLE "slots" ADD COLUMN "campaign_config_secondary_cta_href" varchar DEFAULT '/courses/?linh-vuc=chung-chi-uav';
  ALTER TABLE "slots" ADD COLUMN "campaign_config_footnote" varchar DEFAULT 'Sát hạch theo quy định hiện hành, chứng chỉ do đơn vị có thẩm quyền cấp.';
  ALTER TABLE "slots" ADD COLUMN "proof_config_story_id" integer;
  ALTER TABLE "slots" ADD COLUMN "proof_config_person_id" integer;
  ALTER TABLE "slots_explore_items" ADD CONSTRAINT "slots_explore_items_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "slots_explore_items" ADD CONSTRAINT "slots_explore_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."slots"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slots_rels" ADD CONSTRAINT "slots_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."slots"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slots_rels" ADD CONSTRAINT "slots_rels_courses_fk" FOREIGN KEY ("courses_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "slots_explore_items_order_idx" ON "slots_explore_items" USING btree ("_order");
  CREATE INDEX "slots_explore_items_parent_id_idx" ON "slots_explore_items" USING btree ("_parent_id");
  CREATE INDEX "slots_explore_items_image_idx" ON "slots_explore_items" USING btree ("image_id");
  CREATE INDEX "slots_rels_order_idx" ON "slots_rels" USING btree ("order");
  CREATE INDEX "slots_rels_parent_idx" ON "slots_rels" USING btree ("parent_id");
  CREATE INDEX "slots_rels_path_idx" ON "slots_rels" USING btree ("path");
  CREATE INDEX "slots_rels_courses_id_idx" ON "slots_rels" USING btree ("courses_id");
  ALTER TABLE "slots" ADD CONSTRAINT "slots_proof_config_story_id_student_stories_id_fk" FOREIGN KEY ("proof_config_story_id") REFERENCES "public"."student_stories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "slots" ADD CONSTRAINT "slots_proof_config_person_id_people_id_fk" FOREIGN KEY ("proof_config_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "slots_display_order_idx" ON "slots" USING btree ("display_order");
  CREATE INDEX "slots_proof_config_proof_config_story_idx" ON "slots" USING btree ("proof_config_story_id");
  CREATE INDEX "slots_proof_config_proof_config_person_idx" ON "slots" USING btree ("proof_config_person_id");`)

  await ensureHome01Slots(db)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DELETE FROM "slots" WHERE "key" IN ('home.campaign', 'home.explore', 'home.proof');
  ALTER TABLE "slots_explore_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "slots_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE IF EXISTS "slots_explore_items" CASCADE;
  DROP TABLE IF EXISTS "slots_rels" CASCADE;
  ALTER TABLE "slots" DROP CONSTRAINT IF EXISTS "slots_proof_config_story_id_student_stories_id_fk";
  ALTER TABLE "slots" DROP CONSTRAINT IF EXISTS "slots_proof_config_person_id_people_id_fk";
  DROP INDEX IF EXISTS "slots_display_order_idx";
  DROP INDEX IF EXISTS "slots_proof_config_proof_config_story_idx";
  DROP INDEX IF EXISTS "slots_proof_config_proof_config_person_idx";
  ALTER TABLE "slots" DROP COLUMN IF EXISTS "display_order";
  ALTER TABLE "slots" DROP COLUMN IF EXISTS "campaign_config_eyebrow";
  ALTER TABLE "slots" DROP COLUMN IF EXISTS "campaign_config_secondary_cta_label";
  ALTER TABLE "slots" DROP COLUMN IF EXISTS "campaign_config_secondary_cta_href";
  ALTER TABLE "slots" DROP COLUMN IF EXISTS "campaign_config_footnote";
  ALTER TABLE "slots" DROP COLUMN IF EXISTS "proof_config_story_id";
  ALTER TABLE "slots" DROP COLUMN IF EXISTS "proof_config_person_id";`)
}
