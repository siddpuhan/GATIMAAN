-- Enable Row Level Security (RLS) on all public tables to resolve Supabase security lint warnings

-- Prisma Internal Migrations Table
ALTER TABLE IF EXISTS "public"."_prisma_migrations" ENABLE ROW LEVEL SECURITY;

-- Domain Tables
ALTER TABLE IF EXISTS "public"."users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "public"."services" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "public"."counters" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "public"."counter_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "public"."tickets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "public"."devices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "public"."footfall_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "public"."footfall_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "public"."prediction_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "public"."notifications" ENABLE ROW LEVEL SECURITY;
