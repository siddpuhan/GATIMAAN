import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load env
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const connectionString = process.env.DATABASE_URL || process.env.DIRECT_URL;

async function run() {
  console.log('Connecting to apply RLS...');
  const pool = new pg.Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });

  try {
    const migrationPath = path.resolve(__dirname, '../prisma/migrations/20260930044500_enable_rls_on_all_tables/migration.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');

    console.log('Executing RLS migration SQL...');
    await pool.query(sql);
    console.log('Migration executed successfully.');

    const res = await pool.query(`
      SELECT tablename, rowsecurity 
      FROM pg_tables 
      WHERE schemaname = 'public' 
      ORDER BY tablename;
    `);

    console.log('\nVerified table rowsecurity status:');
    console.table(res.rows);
  } catch (err) {
    console.error('Error applying migration:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

run();
