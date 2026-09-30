import { PrismaClient } from '../generated/client/client.js';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { config } from '../config/env.js';

const connectionString = config.databaseUrl || process.env.DATABASE_URL;

declare global {
  var __pgPool: pg.Pool | undefined;
  var __prismaClient: PrismaClient | undefined;
}

let pool: pg.Pool;

const isLocal = connectionString?.includes('localhost') || connectionString?.includes('127.0.0.1');

if (globalThis.__pgPool) {
  pool = globalThis.__pgPool;
} else {
  pool = new pg.Pool({
    connectionString,
    max: Number(process.env.DB_POOL_MAX ?? 10),
    connectionTimeoutMillis: 30000,
    idleTimeoutMillis: 30000,
    statement_timeout: 45000,
    query_timeout: 45000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    allowExitOnIdle: false,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
  });

  pool.on('error', (err) => {
    // Catch idle client drops so pool silently purges dead connections
    console.warn('[pg.Pool] Idle database client error/closed (pool will reconnect on next query):', err.message);
  });

  if (process.env.NODE_ENV !== 'production') {
    globalThis.__pgPool = pool;
  }
}

function createPrismaClient(): PrismaClient {
  const adapter = new PrismaPg(pool);
  const baseClient = new PrismaClient({
    adapter,
  });

  return baseClient.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          let attempts = 4;
          while (attempts > 0) {
            try {
              return await query(args);
            } catch (err: unknown) {
              const errorMessage = err instanceof Error ? err.message : String(err);
              const isTransientConnError =
                errorMessage.includes('Connection terminated unexpectedly') ||
                errorMessage.includes('Connection terminated due to connection timeout') ||
                errorMessage.includes('timeout exceeded when trying to connect') ||
                errorMessage.includes('terminating connection due to administrator command') ||
                errorMessage.includes('closed unexpectedly') ||
                errorMessage.includes('socket hang up') ||
                errorMessage.includes('ECONNRESET') ||
                errorMessage.includes('ETIMEDOUT') ||
                errorMessage.includes('timed out') ||
                errorMessage.includes('expired transaction') ||
                errorMessage.includes("Can't reach database server") ||
                errorMessage.includes('P1001') ||
                errorMessage.includes('P2028');

              if (isTransientConnError && attempts > 1) {
                attempts--;
                await new Promise((resolve) => setTimeout(resolve, 600));
                continue;
              }
              throw err;
            }
          }
        },
      },
    },
  }) as unknown as PrismaClient;
}

let prisma: PrismaClient;

if (globalThis.__prismaClient) {
  prisma = globalThis.__prismaClient;
} else {
  prisma = createPrismaClient();

  if (process.env.NODE_ENV !== 'production') {
    globalThis.__prismaClient = prisma;
  }
}

export { prisma, pool };

export async function connectDb(): Promise<void> {
  await prisma.$connect();
}

export async function disconnectDb(): Promise<void> {
  await prisma.$disconnect();
  await pool.end();
  globalThis.__pgPool = undefined;
  globalThis.__prismaClient = undefined;
}

export * from '../generated/client/client.js';
