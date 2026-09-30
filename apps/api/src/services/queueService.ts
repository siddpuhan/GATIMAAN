import {
  IssueTicketInput,
  QueuePositionDTO,
  REALTIME_EVENTS,
  TicketDTO,
  TicketStatus,
} from '@gatimaan/shared';
import { and, desc, eq, ilike, inArray, isNull, ne, sql } from 'drizzle-orm';
import { drizzleDb } from '../db/client.js';
import { counters, counterSessions, tickets } from '../db/schema.js';
import { eventBus } from '../events/eventBus.js';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/appErrors.js';
import { etaService } from './etaService.js';

type DbExecutor = typeof drizzleDb | Parameters<Parameters<typeof drizzleDb.transaction>[0]>[0];

async function loadTicket(db: DbExecutor, id: string) {
  return db.query.tickets.findFirst({
    where: eq(tickets.id, id),
    with: { service: true, counter: true },
  });
}

function toTicketDto(ticket: NonNullable<Awaited<ReturnType<typeof loadTicket>>>): TicketDTO {
  return {
    id: ticket.id,
    ticketNumber: ticket.ticketNumber,
    serviceId: ticket.serviceId,
    counterId: ticket.counterId,
    userId: ticket.userId,
    status: ticket.status,
    priority: ticket.priority,
    qrCode: ticket.qrCode,
    issuedAt: ticket.issuedAt,
    calledAt: ticket.calledAt,
    servedAt: ticket.servedAt,
    completedAt: ticket.completedAt,
    cancelledAt: ticket.cancelledAt,
    estimatedWaitSeconds: ticket.estimatedWaitSeconds,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    service: ticket.service,
    counter: ticket.counter,
  };
}

export class QueueService {
  private async emitQueueState(serviceId: string): Promise<void> {
    try {
      const eta = await etaService.calculateServiceEta(serviceId);
      eventBus.emit(REALTIME_EVENTS.QUEUE_UPDATED, {
        serviceId,
        waitingCount: eta.waitingCount,
        activeCountersCount: eta.activeCountersCount,
        estimatedWaitSeconds: eta.estimatedWaitSeconds,
        demandLevel: eta.demandLevel,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error(`[QueueService] Error emitting queue update for service ${serviceId}:`, err);
    }
  }

  async issueTicket(input: IssueTicketInput, userId?: string | null): Promise<TicketDTO> {
    const initialEta = await etaService.calculateServiceEta(input.serviceId);
    const ticket = await drizzleDb.transaction(async (tx) => {
      const serviceResult = await tx.execute<{ id: string; prefix: string; is_active: boolean }>(sql`
        SELECT id, prefix, is_active FROM services WHERE id = ${input.serviceId} FOR UPDATE
      `);
      const service = serviceResult.rows[0];
      if (!service) throw new NotFoundError(`Service with ID '${input.serviceId}' not found`);
      if (!service.is_active) throw new BadRequestError('Cannot issue ticket for inactive Service');

      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      const endOfDay = new Date();
      endOfDay.setUTCHours(23, 59, 59, 999);
      const latestResult = await tx.execute<{ ticket_number: string }>(sql`
        SELECT ticket_number FROM tickets
        WHERE service_id = ${input.serviceId}
          AND created_at >= ${startOfDay} AND created_at <= ${endOfDay}
        ORDER BY created_at DESC LIMIT 1
      `);
      const match = latestResult.rows[0]?.ticket_number.match(/(\d+)$/);
      const nextSequence = match ? Number.parseInt(match[1], 10) + 1 : 1;
      const [created] = await tx.insert(tickets).values({
        ticketNumber: `${service.prefix}${String(nextSequence).padStart(3, '0')}`,
        serviceId: input.serviceId,
        userId: userId ?? null,
        priority: input.priority ?? 1,
        status: TicketStatus.WAITING,
        issuedAt: new Date(),
        estimatedWaitSeconds: initialEta.estimatedWaitSeconds,
        updatedAt: new Date(),
      }).returning({ id: tickets.id });
      const createdTicket = await loadTicket(tx, created.id);
      if (!createdTicket) throw new NotFoundError('Created ticket could not be loaded');
      return toTicketDto(createdTicket);
    });

    eventBus.emit(REALTIME_EVENTS.TICKET_UPDATED, { ticket, action: 'ISSUED' });
    setImmediate(() => void this.emitQueueState(ticket.serviceId));
    return ticket;
  }

  async getTicketById(identifier: string): Promise<TicketDTO> {
    const cleanId = identifier.trim();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId);
    const ticket = await drizzleDb.query.tickets.findFirst({
      where: isUuid
        ? sql`${tickets.id} = ${cleanId} OR ${tickets.ticketNumber} ILIKE ${cleanId}`
        : ilike(tickets.ticketNumber, cleanId),
      orderBy: [desc(tickets.createdAt)],
      with: { service: true, counter: true },
    });
    if (!ticket) throw new NotFoundError(`Ticket with ID '${identifier}' not found`);
    return toTicketDto(ticket);
  }

  async getQueuePosition(identifier: string): Promise<QueuePositionDTO> {
    const result = await drizzleDb.execute<{
      id: string; ticket_number: string; service_id: string; service_name: string;
      status: TicketStatus; priority: number; created_at: Date; issued_at: Date;
      ahead_count: number | string;
    }>(sql`
      SELECT t.id, t.ticket_number, t.service_id, s.name AS service_name,
             t.status, t.priority, t.created_at, t.issued_at,
             CASE WHEN t.status != 'WAITING' THEN 0 ELSE (
               SELECT COUNT(*)::int FROM tickets ahead
               WHERE ahead.service_id = t.service_id AND ahead.status = 'WAITING'
                 AND (ahead.priority > t.priority OR
                      (ahead.priority = t.priority AND ahead.created_at < t.created_at))
             ) END AS ahead_count
      FROM tickets t JOIN services s ON s.id = t.service_id
      WHERE t.id = ${identifier.trim()} OR t.ticket_number ILIKE ${identifier.trim()}
      ORDER BY t.created_at DESC LIMIT 1
    `);
    const row = result.rows[0];
    if (!row) throw new NotFoundError(`Ticket with ID '${identifier}' not found`);
    const aheadCount = Number(row.ahead_count) || 0;
    const isWaiting = row.status === TicketStatus.WAITING;
    const eta = isWaiting
      ? await etaService.calculateTicketEta({
          ticketId: row.id, serviceId: row.service_id, priority: row.priority,
          createdAt: row.created_at, aheadCount,
        })
      : null;
    return {
      ticketId: row.id,
      ticketNumber: row.ticket_number,
      serviceId: row.service_id,
      serviceName: row.service_name,
      status: row.status,
      position: isWaiting ? aheadCount + 1 : 0,
      aheadCount,
      estimatedWaitSeconds: eta?.estimatedWaitSeconds ?? null,
      issuedAt: row.issued_at,
    };
  }

  private async ensureActiveCounterSession(db: DbExecutor, counterId: string, operatorUserId: string) {
    const [counter] = await db.select().from(counters).where(eq(counters.id, counterId)).limit(1);
    if (!counter) throw new NotFoundError(`Counter with ID '${counterId}' not found`);
    if (!counter.isActive) throw new BadRequestError(`Counter '${counter.name}' is inactive`);

    let [session] = await db.select().from(counterSessions).where(and(
      eq(counterSessions.counterId, counterId),
      eq(counterSessions.isActive, true),
      isNull(counterSessions.endedAt),
    )).limit(1);
    if (!session) {
      [session] = await db.insert(counterSessions).values({
        counterId,
        userId: operatorUserId,
        openedAt: new Date(),
        isActive: true,
        updatedAt: new Date(),
      }).returning();
    }
    return { ...session, counter };
  }

  async callNextTicket(operatorUserId: string, counterId: string, serviceId?: string): Promise<TicketDTO | null> {
    const ticket = await drizzleDb.transaction(async (tx) => {
      const activeSession = await this.ensureActiveCounterSession(tx, counterId, operatorUserId);
      const [unfinished] = await tx.select().from(tickets).where(and(
        eq(tickets.counterId, counterId),
        inArray(tickets.status, [TicketStatus.CALLED, TicketStatus.SERVING]),
      )).limit(1);
      if (unfinished) {
        throw new ConflictError(
          `Counter '${activeSession.counter.name}' already has an active ticket (${unfinished.ticketNumber}) in ${unfinished.status} state. Complete or skip it before calling next.`,
        );
      }
      const result = serviceId
        ? await tx.execute<{ id: string }>(sql`
            SELECT id FROM tickets WHERE service_id = ${serviceId} AND status = 'WAITING'
            ORDER BY priority DESC, created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED
          `)
        : await tx.execute<{ id: string }>(sql`
            SELECT id FROM tickets WHERE status = 'WAITING'
            ORDER BY priority DESC, created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED
          `);
      const target = result.rows[0];
      if (!target) return null;
      await tx.update(tickets).set({
        status: TicketStatus.CALLED,
        counterId,
        calledAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(tickets.id, target.id));
      const updated = await loadTicket(tx, target.id);
      if (!updated) throw new NotFoundError('Called ticket could not be loaded');
      return toTicketDto(updated);
    });

    if (ticket) {
      eventBus.emit(REALTIME_EVENTS.TICKET_UPDATED, { ticket, action: 'CALLED' });
      void this.emitQueueState(ticket.serviceId);
    }
    return ticket;
  }

  private async transitionAssignedTicket(params: {
    operatorUserId: string;
    ticketId: string;
    counterId: string;
    from: TicketStatus;
    to: TicketStatus;
    timestampColumn?: 'servedAt' | 'completedAt';
  }): Promise<TicketDTO> {
    return drizzleDb.transaction(async (tx) => {
      await this.ensureActiveCounterSession(tx, params.counterId, params.operatorUserId);
      const result = await tx.execute<{ id: string; status: TicketStatus; counter_id: string | null }>(sql`
        SELECT id, status, counter_id FROM tickets WHERE id = ${params.ticketId} FOR UPDATE
      `);
      const current = result.rows[0];
      if (!current) throw new NotFoundError(`Ticket with ID '${params.ticketId}' not found`);
      if (current.counter_id !== params.counterId) throw new ConflictError('Ticket is assigned to another counter or unassigned');
      if (current.status !== params.from) {
        throw new ConflictError(`Cannot transition ticket in '${current.status}' state. Must be '${params.from}'.`);
      }
      if (params.to === TicketStatus.SERVING) {
        const [alreadyServing] = await tx.select().from(tickets).where(and(
          eq(tickets.counterId, params.counterId),
          eq(tickets.status, TicketStatus.SERVING),
          ne(tickets.id, params.ticketId),
        )).limit(1);
        if (alreadyServing) throw new ConflictError(`Counter already has an active serving ticket (${alreadyServing.ticketNumber})`);
      }

      const now = new Date();
      await tx.update(tickets).set({
        status: params.to,
        ...(params.timestampColumn === 'servedAt' ? { servedAt: now } : {}),
        ...(params.timestampColumn === 'completedAt' ? { completedAt: now } : {}),
        updatedAt: now,
      }).where(eq(tickets.id, params.ticketId));
      const updated = await loadTicket(tx, params.ticketId);
      if (!updated) throw new NotFoundError('Updated ticket could not be loaded');
      return toTicketDto(updated);
    });
  }

  async serveTicket(operatorUserId: string, ticketId: string, counterId: string): Promise<TicketDTO> {
    const ticket = await this.transitionAssignedTicket({
      operatorUserId, ticketId, counterId,
      from: TicketStatus.CALLED, to: TicketStatus.SERVING, timestampColumn: 'servedAt',
    });
    eventBus.emit(REALTIME_EVENTS.TICKET_UPDATED, { ticket, action: 'SERVING' });
    void this.emitQueueState(ticket.serviceId);
    return ticket;
  }

  async completeTicket(operatorUserId: string, ticketId: string, counterId: string): Promise<TicketDTO> {
    const ticket = await this.transitionAssignedTicket({
      operatorUserId, ticketId, counterId,
      from: TicketStatus.SERVING, to: TicketStatus.COMPLETED, timestampColumn: 'completedAt',
    });
    eventBus.emit(REALTIME_EVENTS.TICKET_UPDATED, { ticket, action: 'COMPLETED' });
    void this.emitQueueState(ticket.serviceId);
    return ticket;
  }

  async skipTicket(operatorUserId: string, ticketId: string, counterId: string): Promise<TicketDTO> {
    const ticket = await this.transitionAssignedTicket({
      operatorUserId, ticketId, counterId,
      from: TicketStatus.CALLED, to: TicketStatus.NO_SHOW,
    });
    eventBus.emit(REALTIME_EVENTS.TICKET_UPDATED, { ticket, action: 'SKIPPED' });
    void this.emitQueueState(ticket.serviceId);
    return ticket;
  }

  async cancelTicket(identifier: string, _userId?: string | null): Promise<TicketDTO> {
    const ticket = await drizzleDb.transaction(async (tx) => {
      const result = await tx.execute<{ id: string; status: TicketStatus }>(sql`
        SELECT id, status FROM tickets
        WHERE id = ${identifier.trim()} OR ticket_number ILIKE ${identifier.trim()}
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE
      `);
      const current = result.rows[0];
      if (!current) throw new NotFoundError(`Ticket with ID '${identifier}' not found`);
      if (![TicketStatus.WAITING, TicketStatus.CALLED].includes(current.status)) {
        throw new ConflictError(
          `Cannot cancel ticket in '${current.status}' state. Only WAITING or CALLED tickets can be cancelled.`,
        );
      }
      await tx.update(tickets).set({
        status: TicketStatus.CANCELLED,
        cancelledAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(tickets.id, current.id));
      const updated = await loadTicket(tx, current.id);
      if (!updated) throw new NotFoundError('Cancelled ticket could not be loaded');
      return toTicketDto(updated);
    });

    eventBus.emit(REALTIME_EVENTS.TICKET_UPDATED, { ticket, action: 'CANCELLED' });
    void this.emitQueueState(ticket.serviceId);
    return ticket;
  }
}

export const queueService = new QueueService();
