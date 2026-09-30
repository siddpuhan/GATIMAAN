import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { config } from '../config/env.js';
import * as schema from './schema.js';

const connectionString = config.databaseUrl || process.env.DATABASE_URL;

declare global {
  var __gatimaanPgPool: pg.Pool | undefined;
}

const isLocal = connectionString?.includes('localhost') || connectionString?.includes('127.0.0.1');

export const pool = globalThis.__gatimaanPgPool ?? new pg.Pool({
  connectionString,
  max: Number(process.env.DB_POOL_MAX ?? 4),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 30000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
  ssl: isLocal ? undefined : { rejectUnauthorized: false },
});

pool.on('error', (err) => {
  console.warn('[pg.Pool] Idle database client error; the pool will reconnect:', err.message);
});

if (process.env.NODE_ENV !== 'production') globalThis.__gatimaanPgPool = pool;

export const drizzleDb = drizzle(pool, { schema });

export async function connectDb(): Promise<void> {
  await pool.query('SELECT 1');
}

export async function disconnectDb(): Promise<void> {
  await pool.end();
  globalThis.__gatimaanPgPool = undefined;
}
