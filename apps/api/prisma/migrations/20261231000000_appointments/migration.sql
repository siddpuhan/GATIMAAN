ALTER TYPE "NotificationEventType" ADD VALUE IF NOT EXISTS 'APPOINTMENT_BOOKED';
CREATE TYPE "AppointmentStatus" AS ENUM ('BOOKED', 'CHECKED_IN', 'CANCELLED');
CREATE TABLE "appointment_slots" (
  "id" TEXT PRIMARY KEY, "service_id" TEXT NOT NULL REFERENCES "services"("id") ON DELETE RESTRICT,
  "starts_at" TIMESTAMP(3) NOT NULL, "ends_at" TIMESTAMP(3) NOT NULL,
  "capacity" INTEGER NOT NULL CHECK ("capacity" > 0), "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "appointment_slots_time_check" CHECK ("ends_at" > "starts_at")
);
CREATE UNIQUE INDEX "appointment_slots_service_id_starts_at_key" ON "appointment_slots"("service_id", "starts_at");
CREATE INDEX "appointment_slots_service_id_starts_at_idx" ON "appointment_slots"("service_id", "starts_at");
CREATE TABLE "appointments" (
  "id" TEXT PRIMARY KEY, "slot_id" TEXT NOT NULL REFERENCES "appointment_slots"("id") ON DELETE RESTRICT,
  "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "ticket_id" TEXT UNIQUE REFERENCES "tickets"("id") ON DELETE SET NULL,
  "status" "AppointmentStatus" NOT NULL DEFAULT 'BOOKED',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "appointments_slot_id_status_idx" ON "appointments"("slot_id", "status");
CREATE INDEX "appointments_user_id_status_idx" ON "appointments"("user_id", "status");
CREATE UNIQUE INDEX "appointments_active_user_slot_key" ON "appointments"("user_id", "slot_id") WHERE "status" IN ('BOOKED', 'CHECKED_IN');
ALTER TABLE "appointment_slots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "appointments" ENABLE ROW LEVEL SECURITY;
