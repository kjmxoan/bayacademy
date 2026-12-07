import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "site_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"site_name" varchar DEFAULT 'BAY Academy' NOT NULL,
  	"contact_hotline" varchar,
  	"contact_email" varchar,
  	"contact_address" varchar,
  	"contact_zalo_url" varchar,
  	"contact_fanpage_url" varchar,
  	"contact_youtube_url" varchar,
  	"contact_tiktok_url" varchar,
  	"bank_bank_bin" varchar,
  	"bank_account_number" varchar,
  	"bank_account_name" varchar,
  	"thresholds_waitlist_threshold_default" numeric DEFAULT 5 NOT NULL,
  	"thresholds_almost_full_seats" numeric DEFAULT 2 NOT NULL,
  	"thresholds_alert_new_hours" numeric DEFAULT 24 NOT NULL,
  	"thresholds_alert_held_days" numeric DEFAULT 3 NOT NULL,
  	"features_store" boolean DEFAULT false NOT NULL,
  	"features_accounts" boolean DEFAULT false NOT NULL,
  	"features_online_payment" boolean DEFAULT false NOT NULL,
  	"legal_consent_text" varchar DEFAULT 'Tôi đồng ý cho BAY Academy thu thập và xử lý thông tin cá nhân để tư vấn khóa học theo Chính sách bảo mật.',
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  `)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "site_settings" CASCADE;`)
}
