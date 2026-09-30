import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'prisma/config';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const envCandidates = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'apps/api/.env'),
  path.resolve(currentDir, '.env'),
];

for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}

// If DIRECT_URL points to the unreachable IPv6 direct host (db.*.supabase.co:5432), prefer DATABASE_URL (Supabase Pooler)
const rawDirectUrl = process.env.DIRECT_URL;
const rawDbUrl = process.env.DATABASE_URL;
const directUrlIsUnreachableHost = rawDirectUrl && rawDirectUrl.includes('.supabase.co:5432') && rawDirectUrl.includes('db.');
let datasourceUrl = (directUrlIsUnreachableHost ? rawDbUrl : (rawDbUrl || rawDirectUrl)) || '';

// Prisma Migrate requires session mode (port 5432) rather than transaction mode (port 6543)
if (datasourceUrl.includes('.pooler.supabase.com:6543')) {
  datasourceUrl = datasourceUrl.replace(':6543', ':5432');
}

export default defineConfig({
  schema: './prisma/schema.prisma',
  migrations: {
    directory: './prisma/migrations',
  },
  datasource: {
    url: datasourceUrl,
  },
});
