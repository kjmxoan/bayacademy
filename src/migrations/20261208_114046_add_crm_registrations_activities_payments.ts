import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_registrations_type" AS ENUM('class', 'waitlist', 'early_bird');
  CREATE TYPE "public"."enum_registrations_status" AS ENUM('NEW', 'CONTACTED', 'WAITING', 'HELD', 'PAID', 'COMPLETED', 'CANCELLED');
  CREATE TYPE "public"."enum_registrations_preferred_slot" AS ENUM('weekend', 'weekday', 'flexible');
  CREATE TYPE "public"."enum_registrations_source" AS ENUM('web', 'phone', 'zalo', 'manual', 'walk_in', 'other');
  CREATE TYPE "public"."enum_registrations_cancel_reason_type" AS ENUM('spam', 'no_longer_interested', 'schedule_conflict', 'refunded', 'other');
  CREATE TYPE "public"."enum_registration_activities_kind" AS ENUM('status_change', 'call', 'note', 'resubmit', 'assign', 'payment');
  CREATE TYPE "public"."enum_registration_activities_from_status" AS ENUM('NEW', 'CONTACTED', 'WAITING', 'HELD', 'PAID', 'COMPLETED', 'CANCELLED');
  CREATE TYPE "public"."enum_registration_activities_to_status" AS ENUM('NEW', 'CONTACTED', 'WAITING', 'HELD', 'PAID', 'COMPLETED', 'CANCELLED');
  CREATE TYPE "public"."enum_payments_method" AS ENUM('bank_transfer', 'cash');
  CREATE TYPE "public"."enum_payments_status" AS ENUM('recorded', 'cancelled');
  CREATE TABLE "registrations" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"code" varchar NOT NULL,
  	"type" "enum_registrations_type" DEFAULT 'class' NOT NULL,
  	"status" "enum_registrations_status" DEFAULT 'NEW' NOT NULL,
  	"full_name" varchar NOT NULL,
  	"phone" varchar NOT NULL,
  	"email" varchar,
  	"zalo" varchar,
  	"course_id" integer NOT NULL,
  	"class_id" integer,
  	"preferred_location_id" integer,
  	"preferred_month" varchar,
  	"preferred_slot" "enum_registrations_preferred_slot",
  	"assigned_to_id" integer,
  	"source" "enum_registrations_source" DEFAULT 'web' NOT NULL,
  	"utm_source" varchar,
  	"utm_medium" varchar,
  	"utm_campaign" varchar,
  	"consent_confirmed" boolean DEFAULT false NOT NULL,
  	"consent_at" timestamp(3) with time zone NOT NULL,
  	"note" varchar,
  	"internal_note" varchar,
  	"next_follow_up_at" timestamp(3) with time zone,
  	"amount_due_vnd" numeric,
  	"held_at" timestamp(3) with time zone,
  	"paid_at" timestamp(3) with time zone,
  	"cancelled_at" timestamp(3) with time zone,
  	"cancel_reason_type" "enum_registrations_cancel_reason_type",
  	"cancel_reason" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "registration_activities" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"registration_id" integer NOT NULL,
  	"actor_id" integer,
  	"kind" "enum_registration_activities_kind" DEFAULT 'note' NOT NULL,
  	"from_status" "enum_registration_activities_from_status",
  	"to_status" "enum_registration_activities_to_status",
  	"note" varchar NOT NULL,
  	"at" timestamp(3) with time zone NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payments" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"registration_id" integer NOT NULL,
  	"amount_vnd" numeric NOT NULL,
  	"method" "enum_payments_method" DEFAULT 'bank_transfer' NOT NULL,
  	"paid_at" timestamp(3) with time zone NOT NULL,
  	"bank_ref" varchar,
  	"receipt_image_id" integer,
  	"recorded_by_id" integer,
  	"note" varchar,
  	"status" "enum_payments_status" DEFAULT 'recorded' NOT NULL,
  	"cancelled_at" timestamp(3) with time zone,
  	"cancel_reason" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "registrations_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "registration_activities_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "payments_id" integer;
  ALTER TABLE "registrations" ADD CONSTRAINT "registrations_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "registrations" ADD CONSTRAINT "registrations_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "registrations" ADD CONSTRAINT "registrations_preferred_location_id_locations_id_fk" FOREIGN KEY ("preferred_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "registrations" ADD CONSTRAINT "registrations_assigned_to_id_users_id_fk" FOREIGN KEY ("assigned_to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "registration_activities" ADD CONSTRAINT "registration_activities_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "registration_activities" ADD CONSTRAINT "registration_activities_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payments" ADD CONSTRAINT "payments_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payments" ADD CONSTRAINT "payments_receipt_image_id_media_id_fk" FOREIGN KEY ("receipt_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payments" ADD CONSTRAINT "payments_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "registrations_code_idx" ON "registrations" USING btree ("code");
  CREATE INDEX "registrations_status_idx" ON "registrations" USING btree ("status");
  CREATE INDEX "registrations_phone_idx" ON "registrations" USING btree ("phone");
  CREATE INDEX "registrations_course_idx" ON "registrations" USING btree ("course_id");
  CREATE INDEX "registrations_class_idx" ON "registrations" USING btree ("class_id");
  CREATE INDEX "registrations_preferred_location_idx" ON "registrations" USING btree ("preferred_location_id");
  CREATE INDEX "registrations_assigned_to_idx" ON "registrations" USING btree ("assigned_to_id");
  CREATE INDEX "registrations_updated_at_idx" ON "registrations" USING btree ("updated_at");
  CREATE INDEX "registrations_created_at_idx" ON "registrations" USING btree ("created_at");
  CREATE INDEX "registration_activities_registration_idx" ON "registration_activities" USING btree ("registration_id");
  CREATE INDEX "registration_activities_actor_idx" ON "registration_activities" USING btree ("actor_id");
  CREATE INDEX "registration_activities_at_idx" ON "registration_activities" USING btree ("at");
  CREATE INDEX "registration_activities_updated_at_idx" ON "registration_activities" USING btree ("updated_at");
  CREATE INDEX "registration_activities_created_at_idx" ON "registration_activities" USING btree ("created_at");
  CREATE INDEX "payments_registration_idx" ON "payments" USING btree ("registration_id");
  CREATE INDEX "payments_paid_at_idx" ON "payments" USING btree ("paid_at");
  CREATE INDEX "payments_receipt_image_idx" ON "payments" USING btree ("receipt_image_id");
  CREATE INDEX "payments_recorded_by_idx" ON "payments" USING btree ("recorded_by_id");
  CREATE INDEX "payments_status_idx" ON "payments" USING btree ("status");
  CREATE INDEX "payments_updated_at_idx" ON "payments" USING btree ("updated_at");
  CREATE INDEX "payments_created_at_idx" ON "payments" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_registrations_fk" FOREIGN KEY ("registrations_id") REFERENCES "public"."registrations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_registration_activities_fk" FOREIGN KEY ("registration_activities_id") REFERENCES "public"."registration_activities"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_payments_fk" FOREIGN KEY ("payments_id") REFERENCES "public"."payments"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_registrations_id_idx" ON "payload_locked_documents_rels" USING btree ("registrations_id");
  CREATE INDEX "payload_locked_documents_rels_registration_activities_id_idx" ON "payload_locked_documents_rels" USING btree ("registration_activities_id");
  CREATE INDEX "payload_locked_documents_rels_payments_id_idx" ON "payload_locked_documents_rels" USING btree ("payments_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "registrations" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "registration_activities" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "payments" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "registrations" CASCADE;
  DROP TABLE "registration_activities" CASCADE;
  DROP TABLE "payments" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_registrations_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_registration_activities_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_payments_fk";
  
  DROP INDEX "payload_locked_documents_rels_registrations_id_idx";
  DROP INDEX "payload_locked_documents_rels_registration_activities_id_idx";
  DROP INDEX "payload_locked_documents_rels_payments_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "registrations_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "registration_activities_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "payments_id";
  DROP TYPE "public"."enum_registrations_type";
  DROP TYPE "public"."enum_registrations_status";
  DROP TYPE "public"."enum_registrations_preferred_slot";
  DROP TYPE "public"."enum_registrations_source";
  DROP TYPE "public"."enum_registrations_cancel_reason_type";
  DROP TYPE "public"."enum_registration_activities_kind";
  DROP TYPE "public"."enum_registration_activities_from_status";
  DROP TYPE "public"."enum_registration_activities_to_status";
  DROP TYPE "public"."enum_payments_method";
  DROP TYPE "public"."enum_payments_status";`)
}
