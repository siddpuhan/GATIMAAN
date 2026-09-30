CREATE TYPE "public"."DemandLevel" AS ENUM('LOW', 'MEDIUM', 'HIGH', 'SURGE');--> statement-breakpoint
CREATE TYPE "public"."DeviceType" AS ENUM('GATE', 'KIOSK', 'DISPLAY');--> statement-breakpoint
CREATE TYPE "public"."FootfallEventType" AS ENUM('IN', 'OUT', 'SCAN');--> statement-breakpoint
CREATE TYPE "public"."NotificationChannel" AS ENUM('SMS', 'WHATSAPP', 'WEB_PUSH');--> statement-breakpoint
CREATE TYPE "public"."NotificationStatus" AS ENUM('PENDING', 'SENT', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."TicketStatus" AS ENUM('WAITING', 'CALLED', 'SERVING', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'TRANSFERRED');--> statement-breakpoint
CREATE TYPE "public"."UserRole" AS ENUM('CUSTOMER', 'OPERATOR', 'ADMIN');--> statement-breakpoint
CREATE TABLE "counter_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"counter_id" text NOT NULL,
	"user_id" text NOT NULL,
	"opened_at" timestamp (3) DEFAULT now() NOT NULL,
	"ended_at" timestamp (3),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp (3) DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "counters" (
	"id" text PRIMARY KEY NOT NULL,
	"counter_number" integer NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp (3) DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "devices" (
	"id" text PRIMARY KEY NOT NULL,
	"device_id" text NOT NULL,
	"device_type" "DeviceType" NOT NULL,
	"name" text NOT NULL,
	"location" text,
	"key_hash" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_seen_at" timestamp (3),
	"created_at" timestamp (3) DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "footfall_events" (
	"id" text PRIMARY KEY NOT NULL,
	"device_id" text NOT NULL,
	"client_event_id" text NOT NULL,
	"event_type" "FootfallEventType" NOT NULL,
	"occurred_at" timestamp (3) DEFAULT now() NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "footfall_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"timestamp" timestamp (3) DEFAULT now() NOT NULL,
	"hour_of_day" integer NOT NULL,
	"day_of_week" integer NOT NULL,
	"count_in" integer DEFAULT 0 NOT NULL,
	"count_out" integer DEFAULT 0 NOT NULL,
	"net_occupancy" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"ticket_id" text,
	"user_id" text,
	"channel" "NotificationChannel" NOT NULL,
	"recipient" text NOT NULL,
	"message" text NOT NULL,
	"status" "NotificationStatus" DEFAULT 'PENDING' NOT NULL,
	"read" boolean DEFAULT false NOT NULL,
	"sent_at" timestamp (3),
	"created_at" timestamp (3) DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prediction_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"service_id" text,
	"timestamp" timestamp (3) DEFAULT now() NOT NULL,
	"predicted_wait_seconds" integer NOT NULL,
	"predicted_footfall" integer NOT NULL,
	"demand_level" "DemandLevel" NOT NULL,
	"recommendation" text,
	"created_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"prefix" text NOT NULL,
	"avg_duration_minutes" integer DEFAULT 15 NOT NULL,
	"priority" integer DEFAULT 1 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp (3) DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tickets" (
	"id" text PRIMARY KEY NOT NULL,
	"ticket_number" text NOT NULL,
	"service_id" text NOT NULL,
	"counter_id" text,
	"user_id" text,
	"status" "TicketStatus" DEFAULT 'WAITING' NOT NULL,
	"priority" integer DEFAULT 1 NOT NULL,
	"qr_code" text,
	"issued_at" timestamp (3) DEFAULT now() NOT NULL,
	"called_at" timestamp (3),
	"served_at" timestamp (3),
	"completed_at" timestamp (3),
	"cancelled_at" timestamp (3),
	"estimated_wait_seconds" integer,
	"created_at" timestamp (3) DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"clerk_user_id" text,
	"email" text NOT NULL,
	"name" text,
	"phone" text,
	"role" "UserRole" DEFAULT 'CUSTOMER' NOT NULL,
	"created_at" timestamp (3) DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "counter_sessions" ADD CONSTRAINT "counter_sessions_counter_id_counters_id_fk" FOREIGN KEY ("counter_id") REFERENCES "public"."counters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counter_sessions" ADD CONSTRAINT "counter_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "footfall_events" ADD CONSTRAINT "footfall_events_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prediction_snapshots" ADD CONSTRAINT "prediction_snapshots_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_counter_id_counters_id_fk" FOREIGN KEY ("counter_id") REFERENCES "public"."counters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "counter_sessions_counter_id_opened_at_idx" ON "counter_sessions" USING btree ("counter_id","opened_at");--> statement-breakpoint
CREATE INDEX "counter_sessions_user_id_idx" ON "counter_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "counter_sessions_is_active_idx" ON "counter_sessions" USING btree ("is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "counters_counter_number_key" ON "counters" USING btree ("counter_number");--> statement-breakpoint
CREATE INDEX "counters_counter_number_idx" ON "counters" USING btree ("counter_number");--> statement-breakpoint
CREATE INDEX "counters_is_active_idx" ON "counters" USING btree ("is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "devices_device_id_key" ON "devices" USING btree ("device_id");--> statement-breakpoint
CREATE UNIQUE INDEX "devices_key_hash_key" ON "devices" USING btree ("key_hash");--> statement-breakpoint
CREATE INDEX "devices_device_id_idx" ON "devices" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "devices_device_type_idx" ON "devices" USING btree ("device_type");--> statement-breakpoint
CREATE INDEX "devices_is_active_idx" ON "devices" USING btree ("is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "footfall_events_device_id_client_event_id_key" ON "footfall_events" USING btree ("device_id","client_event_id");--> statement-breakpoint
CREATE INDEX "footfall_events_occurred_at_idx" ON "footfall_events" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "footfall_events_device_id_idx" ON "footfall_events" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "footfall_snapshots_timestamp_idx" ON "footfall_snapshots" USING btree ("timestamp");--> statement-breakpoint
CREATE INDEX "footfall_snapshots_hour_of_day_day_of_week_idx" ON "footfall_snapshots" USING btree ("hour_of_day","day_of_week");--> statement-breakpoint
CREATE INDEX "notifications_ticket_id_idx" ON "notifications" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "notifications_user_id_idx" ON "notifications" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "notifications_status_idx" ON "notifications" USING btree ("status");--> statement-breakpoint
CREATE INDEX "notifications_read_idx" ON "notifications" USING btree ("read");--> statement-breakpoint
CREATE INDEX "prediction_snapshots_service_id_idx" ON "prediction_snapshots" USING btree ("service_id");--> statement-breakpoint
CREATE INDEX "prediction_snapshots_timestamp_idx" ON "prediction_snapshots" USING btree ("timestamp");--> statement-breakpoint
CREATE UNIQUE INDEX "services_code_key" ON "services" USING btree ("code");--> statement-breakpoint
CREATE INDEX "services_code_idx" ON "services" USING btree ("code");--> statement-breakpoint
CREATE INDEX "services_is_active_idx" ON "services" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "tickets_service_id_status_created_at_idx" ON "tickets" USING btree ("service_id","status","created_at");--> statement-breakpoint
CREATE INDEX "tickets_ticket_number_idx" ON "tickets" USING btree ("ticket_number");--> statement-breakpoint
CREATE INDEX "tickets_counter_id_idx" ON "tickets" USING btree ("counter_id");--> statement-breakpoint
CREATE INDEX "tickets_user_id_idx" ON "tickets" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "tickets_status_idx" ON "tickets" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "unique_serving_ticket_per_counter" ON "tickets" USING btree ("counter_id") WHERE "tickets"."status" = 'SERVING';--> statement-breakpoint
CREATE UNIQUE INDEX "users_clerk_user_id_key" ON "users" USING btree ("clerk_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_key" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "users_phone_key" ON "users" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "users_email_idx" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "users_phone_idx" ON "users" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "users_clerk_user_id_idx" ON "users" USING btree ("clerk_user_id");