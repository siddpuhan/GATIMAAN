import { randomUUID } from 'node:crypto';
import type { InferSelectModel } from 'drizzle-orm';
import { pool } from '../../db/client.js';
import {
  counters,
  counterSessions,
  devices,
  footfallEvents,
  footfallSnapshots,
  notifications,
  predictionSnapshots,
  services,
  tickets,
  users,
} from '../../db/schema.js';

type Query = Record<string, unknown>;
type UserRow = InferSelectModel<typeof users>;
type CounterSessionRow = InferSelectModel<typeof counterSessions>;
type FootfallEventRow = InferSelectModel<typeof footfallEvents>;
type DeviceRow = InferSelectModel<typeof devices>;

const columnNames: Record<string, string> = {
  id: 'id', clerkUserId: 'clerk_user_id', email: 'email', name: 'name', phone: 'phone', role: 'role',
  code: 'code', description: 'description', prefix: 'prefix', avgDurationMinutes: 'avg_duration_minutes',
  priority: 'priority', isActive: 'is_active', counterNumber: 'counter_number', counterId: 'counter_id',
  userId: 'user_id', openedAt: 'opened_at', endedAt: 'ended_at', ticketNumber: 'ticket_number',
  serviceId: 'service_id', status: 'status', qrCode: 'qr_code', issuedAt: 'issued_at', calledAt: 'called_at',
  servedAt: 'served_at', completedAt: 'completed_at', cancelledAt: 'cancelled_at',
  estimatedWaitSeconds: 'estimated_wait_seconds', deviceId: 'device_id', deviceType: 'device_type',
  location: 'location', keyHash: 'key_hash', lastSeenAt: 'last_seen_at', clientEventId: 'client_event_id',
  eventType: 'event_type', occurredAt: 'occurred_at', metadata: 'metadata', timestamp: 'timestamp',
  hourOfDay: 'hour_of_day', dayOfWeek: 'day_of_week', countIn: 'count_in', countOut: 'count_out',
  netOccupancy: 'net_occupancy', predictedWaitSeconds: 'predicted_wait_seconds',
  predictedFootfall: 'predicted_footfall', demandLevel: 'demand_level', recommendation: 'recommendation',
  ticketId: 'ticket_id', channel: 'channel', recipient: 'recipient', message: 'message', read: 'read',
  sentAt: 'sent_at', createdAt: 'created_at', updatedAt: 'updated_at',
};

function camelizeRow<T>(row: Record<string, unknown>): T {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [
    key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()), value,
  ])) as T;
}

function buildWhere(where: Query | undefined, values: unknown[]): string {
  if (!where || Object.keys(where).length === 0) return 'TRUE';
  const clauses: string[] = [];
  for (const [key, value] of Object.entries(where)) {
    if (key === 'OR' && Array.isArray(value)) {
      clauses.push(`(${value.map((entry) => buildWhere(entry as Query, values)).join(' OR ')})`);
      continue;
    }
    const column = columnNames[key];
    if (!column) throw new Error(`Unsupported test query field: ${key}`);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const operator = value as Query;
      if (Array.isArray(operator.in)) {
        const placeholders = operator.in.map((item) => { values.push(item); return `$${values.length}`; });
        clauses.push(`"${column}" IN (${placeholders.join(', ')})`);
      } else if (operator.gte instanceof Date) {
        values.push(operator.gte);
        clauses.push(`"${column}" >= $${values.length}`);
      } else if (typeof operator.startsWith === 'string') {
        values.push(`${operator.startsWith}%`);
        clauses.push(`"${column}" LIKE $${values.length}`);
      }
      continue;
    }
    values.push(value);
    clauses.push(`"${column}" = $${values.length}`);
  }
  return clauses.join(' AND ');
}

function makeModel<Row>(table: string) {
  return {
    async create(args: { data: Query }): Promise<Row> {
      const data = { id: randomUUID(), updatedAt: new Date(), ...args.data };
      const entries = Object.entries(data).filter(([, value]) => value !== undefined);
      const columns = entries.map(([key]) => `"${columnNames[key]}"`).join(', ');
      const placeholders = entries.map((_, index) => `$${index + 1}`).join(', ');
      const result = await pool.query(`INSERT INTO "${table}" (${columns}) VALUES (${placeholders}) RETURNING *`, entries.map(([, value]) => value));
      return camelizeRow<Row>(result.rows[0]);
    },
    async findUnique(args: { where: Query }): Promise<Row | null> {
      const values: unknown[] = [];
      const result = await pool.query(`SELECT * FROM "${table}" WHERE ${buildWhere(args.where, values)} LIMIT 1`, values);
      return result.rows[0] ? camelizeRow<Row>(result.rows[0]) : null;
    },
    async findFirst(args: { where?: Query; orderBy?: Query } = {}): Promise<Row | null> {
      const values: unknown[] = [];
      const order = args.orderBy ? Object.entries(args.orderBy)[0] : undefined;
      const orderSql = order ? ` ORDER BY "${columnNames[order[0]]}" ${order[1] === 'desc' ? 'DESC' : 'ASC'}` : '';
      const result = await pool.query(`SELECT * FROM "${table}" WHERE ${buildWhere(args.where, values)}${orderSql} LIMIT 1`, values);
      return result.rows[0] ? camelizeRow<Row>(result.rows[0]) : null;
    },
    async findMany(args: { where?: Query; orderBy?: Query; include?: Query } = {}): Promise<Row[]> {
      const values: unknown[] = [];
      const order = args.orderBy ? Object.entries(args.orderBy)[0] : undefined;
      const orderSql = order ? ` ORDER BY "${columnNames[order[0]]}" ${order[1] === 'desc' ? 'DESC' : 'ASC'}` : '';
      const result = await pool.query(`SELECT * FROM "${table}" WHERE ${buildWhere(args.where, values)}${orderSql}`, values);
      return result.rows.map((row) => camelizeRow<Row>(row));
    },
    async update(args: { where: Query; data: Query }): Promise<Row> {
      const data = { ...args.data, updatedAt: new Date() };
      const entries = Object.entries(data).filter(([, value]) => value !== undefined);
      const values = entries.map(([, value]) => value);
      const setSql = entries.map(([key], index) => `"${columnNames[key]}" = $${index + 1}`).join(', ');
      const result = await pool.query(`UPDATE "${table}" SET ${setSql} WHERE ${buildWhere(args.where, values)} RETURNING *`, values);
      return camelizeRow<Row>(result.rows[0]);
    },
    async delete(args: { where: Query }): Promise<Row> {
      const values: unknown[] = [];
      const result = await pool.query(`DELETE FROM "${table}" WHERE ${buildWhere(args.where, values)} RETURNING *`, values);
      return camelizeRow<Row>(result.rows[0]);
    },
    async deleteMany(args: { where?: Query } = {}): Promise<{ count: number }> {
      const values: unknown[] = [];
      const result = await pool.query(`DELETE FROM "${table}" WHERE ${buildWhere(args.where, values)}`, values);
      return { count: result.rowCount ?? 0 };
    },
  };
}

const userModel = makeModel<UserRow>('users');
const counterSessionModel = makeModel<CounterSessionRow>('counter_sessions');
const footfallEventModel = makeModel<FootfallEventRow>('footfall_events');

export const testDb = {
  user: {
    ...userModel,
    async upsert(args: { where: { clerkUserId: string }; update: Query; create: Query }): Promise<UserRow> {
      const existing = await userModel.findUnique({ where: args.where });
      return existing
        ? userModel.update({ where: args.where, data: args.update })
        : userModel.create({ data: args.create });
    },
  },
  service: makeModel<InferSelectModel<typeof services>>('services'),
  counter: makeModel<InferSelectModel<typeof counters>>('counters'),
  counterSession: {
    ...counterSessionModel,
    async findUnique(args: { where: Query; include?: { user?: boolean } }): Promise<(CounterSessionRow & { user?: UserRow }) | null> {
      const session = await counterSessionModel.findUnique(args);
      if (!session || !args.include?.user) return session;
      const user = await userModel.findUnique({ where: { id: session.userId } });
      return { ...session, ...(user ? { user } : {}) };
    },
  },
  ticket: makeModel<InferSelectModel<typeof tickets>>('tickets'),
  device: makeModel<DeviceRow>('devices'),
  footfallEvent: {
    ...footfallEventModel,
    async findMany(args: { where?: Query; orderBy?: Query; include?: { device?: boolean } } = {}): Promise<Array<FootfallEventRow & { device?: DeviceRow }>> {
      const events = await footfallEventModel.findMany(args);
      if (!args.include?.device) return events;
      return Promise.all(events.map(async (event) => {
        const device = await testDb.device.findUnique({ where: { id: event.deviceId } });
        return { ...event, ...(device ? { device } : {}) };
      }));
    },
  },
  footfallSnapshot: makeModel<InferSelectModel<typeof footfallSnapshots>>('footfall_snapshots'),
  predictionSnapshot: makeModel<InferSelectModel<typeof predictionSnapshots>>('prediction_snapshots'),
  notification: makeModel<InferSelectModel<typeof notifications>>('notifications'),
};
