-- Add EMAIL to NotificationChannel enum
ALTER TYPE "NotificationChannel" ADD VALUE IF NOT EXISTS 'EMAIL';

-- Create NotificationEventType and NotificationJobStatus enums
CREATE TYPE "NotificationEventType" AS ENUM ('TICKET_ISSUED', 'TICKET_CALLED', 'TICKET_COMPLETED');
CREATE TYPE "NotificationJobStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED');

-- Add optional per-ticket contact fields on tickets
ALTER TABLE "tickets"
  ADD COLUMN IF NOT EXISTS "contact_phone" TEXT,
  ADD COLUMN IF NOT EXISTS "contact_email" TEXT;

-- Create durable notification_jobs table
CREATE TABLE "notification_jobs" (
  "id" TEXT NOT NULL,
  "ticket_id" TEXT,
  "user_id" TEXT,
  "event_type" "NotificationEventType" NOT NULL,
  "channel" "NotificationChannel" NOT NULL,
  "recipient" TEXT,
  "subject" TEXT,
  "message" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "status" "NotificationJobStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "max_attempts" INTEGER NOT NULL DEFAULT 3,
  "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "provider_name" TEXT,
  "provider_message_id" TEXT,
  "last_error" TEXT,
  "sent_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "notification_jobs_pkey" PRIMARY KEY ("id")
);

-- Indexes and Foreign Keys
CREATE UNIQUE INDEX "notification_jobs_idempotency_key_key" ON "notification_jobs"("idempotency_key");
CREATE INDEX "notification_jobs_status_next_attempt_at_idx" ON "notification_jobs"("status", "next_attempt_at");
CREATE INDEX "notification_jobs_ticket_id_idx" ON "notification_jobs"("ticket_id");
CREATE INDEX "notification_jobs_user_id_idx" ON "notification_jobs"("user_id");
CREATE INDEX "notification_jobs_channel_idx" ON "notification_jobs"("channel");

ALTER TABLE "notification_jobs"
  ADD CONSTRAINT "notification_jobs_ticket_id_fkey"
  FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "notification_jobs"
  ADD CONSTRAINT "notification_jobs_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Defense-in-depth: Enable RLS and revoke PostgREST public access
ALTER TABLE IF EXISTS "public"."notification_jobs" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."notification_jobs" FROM anon, authenticated;
