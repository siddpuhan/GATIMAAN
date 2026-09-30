import { defineConfig } from 'drizzle-kit';

/**
 * This config describes the existing Supabase PostgreSQL schema. It does not
 * provision a database or run migrations. Database changes require a separate,
 * explicitly approved migration workflow.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
});
