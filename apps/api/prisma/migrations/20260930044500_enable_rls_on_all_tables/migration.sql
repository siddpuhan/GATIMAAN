-- ===========================================================================
-- Migration: Enable Row Level Security (RLS) on all public schema tables
-- Purpose: Resolve Supabase Security Advisor linter errors (rls_disabled_in_public)
-- Architecture: GATIMAAN Modular Monolith accesses PostgreSQL via Prisma 
-- as the trusted database owner (postgres/service_role), bypassing RLS.
-- Direct client access through Supabase PostgREST (anon/authenticated) is 
-- locked down and blocked completely.
-- ===========================================================================

-- 1. Prisma Internal Migrations Table
ALTER TABLE IF EXISTS "public"."_prisma_migrations" ENABLE ROW LEVEL SECURITY;

-- 2. Domain Entities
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

-- 3. Defense-in-depth: Revoke all baseline PostgREST public permissions
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM anon, authenticated;
