import {
  CreateCounterInput,
  UpdateCounterInput,
  CounterDTO,
  CounterWithSessionDTO,
  CounterSessionDTO,
} from '@gatimaan/shared';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { drizzleDb } from '../db/client.js';
import { counters, counterSessions, users } from '../db/schema.js';
import { NotFoundError, ConflictError, BadRequestError } from '../errors/appErrors.js';

type DatabaseExecutor = Parameters<Parameters<typeof drizzleDb.transaction>[0]>[0] | typeof drizzleDb;

async function findActiveSession(db: DatabaseExecutor, counterId: string) {
  const [row] = await db
    .select({
      session: counterSessions,
      userId: users.id,
      userName: users.name,
      userEmail: users.email,
      userClerkId: users.clerkUserId,
    })
    .from(counterSessions)
    .innerJoin(users, eq(users.id, counterSessions.userId))
    .where(
      and(
        eq(counterSessions.counterId, counterId),
        eq(counterSessions.isActive, true),
        isNull(counterSessions.endedAt)
      )
    )
    .orderBy(desc(counterSessions.openedAt))
    .limit(1);

  if (!row) return null;
  return {
    ...row.session,
    user: {
      id: row.userId,
      name: row.userName,
      email: row.userEmail,
      clerkUserId: row.userClerkId,
    },
  };
}

function toSessionDto(session: NonNullable<Awaited<ReturnType<typeof findActiveSession>>>): CounterSessionDTO {
  return {
    id: session.id,
    counterId: session.counterId,
    userId: session.userId,
    openedAt: session.openedAt,
    endedAt: session.endedAt,
    isActive: session.isActive,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    user: session.user,
  };
}

function toCounterDto(counter: typeof counters.$inferSelect): CounterDTO {
  return {
    id: counter.id,
    counterNumber: counter.counterNumber,
    name: counter.name,
    isActive: counter.isActive,
    createdAt: counter.createdAt,
    updatedAt: counter.updatedAt,
  };
}

export class CountersService {
  async listCounters(): Promise<CounterWithSessionDTO[]> {
    const rows = await drizzleDb.select().from(counters).orderBy(asc(counters.counterNumber));
    return Promise.all(
      rows.map(async (counter) => ({
        ...toCounterDto(counter),
        currentSession: await findActiveSession(drizzleDb, counter.id).then((session) =>
          session ? toSessionDto(session) : null
        ),
      }))
    );
  }

  async getCounterById(id: string): Promise<CounterWithSessionDTO> {
    const [counter] = await drizzleDb.select().from(counters).where(eq(counters.id, id)).limit(1);
    if (!counter) throw new NotFoundError(`Counter with ID '${id}' not found`);
    const session = await findActiveSession(drizzleDb, id);
    return { ...toCounterDto(counter), currentSession: session ? toSessionDto(session) : null };
  }

  async createCounter(data: CreateCounterInput): Promise<CounterDTO> {
    const [existing] = await drizzleDb
      .select({ id: counters.id })
      .from(counters)
      .where(eq(counters.counterNumber, data.counterNumber))
      .limit(1);
    if (existing) throw new ConflictError(`Counter with number '${data.counterNumber}' already exists`);

    const now = new Date();
    const [counter] = await drizzleDb
      .insert(counters)
      .values({ ...data, isActive: data.isActive ?? true, createdAt: now, updatedAt: now })
      .returning();
    return toCounterDto(counter);
  }

  async updateCounter(id: string, data: UpdateCounterInput): Promise<CounterDTO> {
    await this.getCounterById(id);
    if (data.counterNumber !== undefined) {
      const [existing] = await drizzleDb
        .select({ id: counters.id })
        .from(counters)
        .where(eq(counters.counterNumber, data.counterNumber))
        .limit(1);
      if (existing && existing.id !== id) {
        throw new ConflictError(`Counter with number '${data.counterNumber}' already exists`);
      }
    }

    const [updated] = await drizzleDb
      .update(counters)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(counters.id, id))
      .returning();
    return toCounterDto(updated);
  }

  async setCounterStatus(id: string, isActive: boolean): Promise<CounterDTO> {
    await this.getCounterById(id);
    const [updated] = await drizzleDb
      .update(counters)
      .set({ isActive, updatedAt: new Date() })
      .where(eq(counters.id, id))
      .returning();
    return toCounterDto(updated);
  }

  async openCounterSession(counterId: string, userId: string): Promise<CounterSessionDTO> {
    return drizzleDb.transaction(async (tx) => {
      const [counter] = await tx.select().from(counters).where(eq(counters.id, counterId)).limit(1);
      if (!counter) throw new NotFoundError(`Counter with ID '${counterId}' not found`);
      if (!counter.isActive) throw new BadRequestError(`Cannot open inactive Counter '${counter.name}'`);
      if (await findActiveSession(tx, counterId)) {
        throw new ConflictError(`Counter '${counter.name}' already has an active session`);
      }

      const now = new Date();
      const [created] = await tx
        .insert(counterSessions)
        .values({ counterId, userId, openedAt: now, endedAt: null, isActive: true, createdAt: now, updatedAt: now })
        .returning();
      const session = await findActiveSession(tx, counterId);
      if (!session) throw new Error(`Created counter session '${created.id}' could not be loaded`);
      return toSessionDto(session);
    });
  }

  async closeCounterSession(counterId: string): Promise<CounterSessionDTO> {
    return drizzleDb.transaction(async (tx) => {
      const [counter] = await tx.select().from(counters).where(eq(counters.id, counterId)).limit(1);
      if (!counter) throw new NotFoundError(`Counter with ID '${counterId}' not found`);
      const activeSession = await findActiveSession(tx, counterId);
      if (!activeSession) {
        throw new ConflictError(`Counter '${counter.name}' does not have an active open session to close`);
      }

      const now = new Date();
      await tx
        .update(counterSessions)
        .set({ endedAt: now, isActive: false, updatedAt: now })
        .where(eq(counterSessions.id, activeSession.id));
      return toSessionDto({ ...activeSession, endedAt: now, isActive: false, updatedAt: now });
    });
  }
}

export const countersService = new CountersService();
