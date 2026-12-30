import {
  TicketDTO,
  QueuePositionDTO,
  IssueTicketInput,
  TicketStatus,
  UserRole,
  NotificationEventType,
  REALTIME_EVENTS,
} from '@gatimaan/shared';
import { prisma } from '../db/client.js';
import { eventBus } from '../events/eventBus.js';
import { etaService } from './etaService.js';
import { createTicketNotificationJobs } from './notifications/transactionalJobs.js';
import {
  NotFoundError,
  ConflictError,
  BadRequestError,
  ForbiddenError,
} from '../errors/appErrors.js';

export class QueueService {
  private assertTicketAccess(ticketUserId: string | null, actor: { id: string; role: UserRole }): void {
    if (actor.role === UserRole.ADMIN || actor.role === UserRole.OPERATOR || ticketUserId === actor.id) {
      return;
    }
    throw new ForbiddenError('You cannot access this ticket');
  }
  /**
   * Helper to compute and emit the current queue state for a service.
   * Runs asynchronously outside of transactional critical paths.
   */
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

  /**
   * Concurrency-safe ticket issuance.
   * Locks the target Service row with FOR UPDATE and retrieves the latest ticket number
   * in a single consolidated SQL statement to minimize transaction duration and roundtrips.
   */
  async issueTicket(
    input: IssueTicketInput,
    userId?: string | null,
    appointmentId?: string
  ): Promise<TicketDTO> {
    // 1. Compute initial dynamic estimated wait time for the newly issued ticket
    const initialEta = await etaService.calculateServiceEta(input.serviceId);
    const estimatedWaitSeconds = initialEta.estimatedWaitSeconds;

    const ticket = await prisma.$transaction(
      async (tx) => {
        if (appointmentId) {
          const rows = await tx.$queryRaw<Array<{ user_id: string; status: string; service_id: string; starts_at: Date; ends_at: Date }>>`
            SELECT a.user_id, a.status, s.service_id, s.starts_at, s.ends_at
            FROM appointments a JOIN appointment_slots s ON s.id = a.slot_id
            WHERE a.id = ${appointmentId} FOR UPDATE OF a`;
          const booking = rows[0];
          if (!booking || !userId || booking.user_id !== userId) throw new NotFoundError('Appointment not found');
          if (booking.status !== 'BOOKED') throw new ConflictError('Appointment is not available for check-in');
          if (booking.service_id !== input.serviceId) throw new ConflictError('Appointment service does not match');
          const now = Date.now();
          if (now < booking.starts_at.getTime() - 15 * 60_000 || now > booking.ends_at.getTime() + 15 * 60_000) {
            throw new ConflictError('Check-in is available from 15 minutes before until 15 minutes after the slot');
          }
        }
        // Compute calendar day boundary in UTC
        const startOfDay = new Date();
        startOfDay.setUTCHours(0, 0, 0, 0);
        const endOfDay = new Date();
        endOfDay.setUTCHours(23, 59, 59, 999);

        // 1. Lock the service row for update to serialize daily sequence generation for this service
        const services = await tx.$queryRaw<
          Array<{ id: string; prefix: string; is_active: boolean }>
        >`SELECT id, prefix, is_active FROM "services" WHERE id = ${input.serviceId} FOR UPDATE`;

        if (!services || services.length === 0) {
          throw new NotFoundError(`Service with ID '${input.serviceId}' not found`);
        }

        const service = services[0];
        if (!service.is_active) {
          throw new BadRequestError(`Cannot issue ticket for inactive Service`);
        }

        // 2. Find latest ticket issued today for this service under fresh snapshot
        const latestTickets = await tx.$queryRaw<Array<{ ticket_number: string }>>`
          SELECT ticket_number FROM "tickets"
          WHERE service_id = ${input.serviceId}
            AND created_at >= ${startOfDay}
            AND created_at <= ${endOfDay}
          ORDER BY created_at DESC
          LIMIT 1
        `;

        let nextSeq = 1;
        if (latestTickets && latestTickets.length > 0) {
          const lastNumber = latestTickets[0].ticket_number;
          const match = lastNumber.match(/(\d+)$/);
          if (match) {
            nextSeq = parseInt(match[1], 10) + 1;
          }
        }

        const paddedSeq = String(nextSeq).padStart(3, '0');
        const ticketNumber = `${service.prefix}${paddedSeq}`;
        const normalizedPhone = input.contactPhone?.trim() || null;
        const normalizedEmail = input.contactEmail?.trim().toLowerCase() || null;

        // 3. Create the new WAITING ticket with estimatedWaitSeconds populated
        const created = await tx.ticket.create({
          data: {
            ticketNumber,
            serviceId: input.serviceId,
            userId: userId || null,
            priority: input.priority ?? 1,
            status: 'WAITING',
            contactPhone: normalizedPhone,
            contactEmail: normalizedEmail,
            issuedAt: new Date(),
            estimatedWaitSeconds,
          },
          include: {
            service: {
              select: {
                id: true,
                code: true,
                name: true,
                prefix: true,
                avgDurationMinutes: true,
              },
            },
            counter: {
              select: {
                id: true,
                counterNumber: true,
                name: true,
              },
            },
          },
        });

        await createTicketNotificationJobs(tx, created.id, NotificationEventType.TICKET_ISSUED);
        if (appointmentId) {
          await tx.appointment.update({ where: { id: appointmentId }, data: { status: 'CHECKED_IN', ticketId: created.id } });
        }
        return {
          id: created.id,
          ticketNumber: created.ticketNumber,
          serviceId: created.serviceId,
          counterId: created.counterId,
          userId: created.userId,
          status: created.status as TicketStatus,
          priority: created.priority,
          qrCode: created.qrCode,
          issuedAt: created.issuedAt,
          calledAt: created.calledAt,
          servedAt: created.servedAt,
          completedAt: created.completedAt,
          cancelledAt: created.cancelledAt,
          estimatedWaitSeconds: created.estimatedWaitSeconds,
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
          service: created.service,
          counter: created.counter,
        };
      },
      { maxWait: 25000, timeout: 45000 }
    );

    // Best-effort sync of user's phone if provided and currently unset
    if (userId && input.contactPhone?.trim()) {
      await prisma.user
        .updateMany({
          where: { id: userId, phone: null },
          data: { phone: input.contactPhone.trim() },
        })
        .catch(() => {
          // Ignore unique constraint if another profile already has this phone
        });
    }

    // Emit event strictly after transaction commit
    eventBus.emit(REALTIME_EVENTS.TICKET_UPDATED, {
      ticket,
      action: 'ISSUED',
    });
    setImmediate(() => {
      void this.emitQueueState(ticket.serviceId);
    });

    return ticket;
  }

  /**
   * Retrieve ticket by database UUID or human-facing ticketNumber.
   */
  async getTicketById(identifier: string, actor: { id: string; role: UserRole }): Promise<TicketDTO> {
    const cleanId = identifier.trim();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId);

    const ticketInclude = {
      service: {
        select: {
          id: true,
          code: true,
          name: true,
          prefix: true,
          avgDurationMinutes: true,
        },
      },
      counter: {
        select: {
          id: true,
          counterNumber: true,
          name: true,
        },
      },
    };

    let ticket = null;
    if (isUuid) {
      ticket = await prisma.ticket.findUnique({
        where: { id: cleanId },
        include: ticketInclude,
      });
    }

    // Fallback or non-UUID lookup by ticketNumber (case-insensitive, newest first)
    if (!ticket) {
      ticket = await prisma.ticket.findFirst({
        where: {
          ticketNumber: { equals: cleanId, mode: 'insensitive' },
        },
        orderBy: { createdAt: 'desc' },
        include: ticketInclude,
      });
    }

    if (!ticket) {
      throw new NotFoundError(`Ticket with ID '${identifier}' not found`);
    }

    this.assertTicketAccess(ticket.userId, actor);

    return {
      id: ticket.id,
      ticketNumber: ticket.ticketNumber,
      serviceId: ticket.serviceId,
      counterId: ticket.counterId,
      userId: ticket.userId,
      status: ticket.status as TicketStatus,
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

  /**
   * Retrieve active ticket currently assigned to a counter (CALLED or SERVING).
   */
  async getActiveTicketForCounter(counterId: string): Promise<TicketDTO | null> {
    const ticketInclude = {
      service: {
        select: {
          id: true,
          code: true,
          name: true,
          prefix: true,
          avgDurationMinutes: true,
        },
      },
      counter: {
        select: {
          id: true,
          counterNumber: true,
          name: true,
        },
      },
    };

    const ticket = await prisma.ticket.findFirst({
      where: {
        counterId,
        status: { in: ['CALLED', 'SERVING'] },
      },
      orderBy: { updatedAt: 'desc' },
      include: ticketInclude,
    });

    if (!ticket) return null;

    return {
      id: ticket.id,
      ticketNumber: ticket.ticketNumber,
      serviceId: ticket.serviceId,
      counterId: ticket.counterId,
      userId: ticket.userId,
      status: ticket.status as TicketStatus,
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

  /**
   * Calculate dynamic queue position and estimated wait time in a single optimized DB roundtrip.
   * Supports lookup by database UUID or human-facing ticketNumber.
   */
  async getQueuePosition(identifier: string, actor: { id: string; role: UserRole }): Promise<QueuePositionDTO> {
    const cleanId = identifier.trim();

    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        ticket_number: string;
        service_id: string;
        service_name: string;
        avg_duration_minutes: number;
        status: string;
        priority: number;
        created_at: Date;
        issued_at: Date;
        user_id: string | null;
        ahead_count: number | bigint | string;
      }>
    >`
      SELECT 
        t.id,
        t.ticket_number,
        t.service_id,
        s.name AS service_name,
        s.avg_duration_minutes,
        t.status,
        t.priority,
        t.created_at,
        t.issued_at,
        t.user_id,
        CASE 
          WHEN t.status != 'WAITING' THEN 0
          ELSE (
            SELECT COUNT(*)::int
            FROM "tickets" ahead
            WHERE ahead.service_id = t.service_id
              AND ahead.status = 'WAITING'
              AND (
                ahead.priority > t.priority
                OR (ahead.priority = t.priority AND ahead.created_at < t.created_at)
              )
          )
        END AS ahead_count
      FROM "tickets" t
      JOIN "services" s ON s.id = t.service_id
      WHERE t.id = ${cleanId} OR UPPER(t.ticket_number) = UPPER(${cleanId})
      ORDER BY t.created_at DESC
      LIMIT 1
    `;

    if (!rows || rows.length === 0) {
      throw new NotFoundError(`Ticket with ID '${identifier}' not found`);
    }

    const row = rows[0];
    this.assertTicketAccess(row.user_id, actor);
    const aheadCount = Number(row.ahead_count) || 0;
    const isWaiting = row.status === 'WAITING';
    const position = isWaiting ? aheadCount + 1 : 0;

    let estimatedWaitSeconds: number | null = null;
    if (isWaiting) {
      const eta = await etaService.calculateTicketEta({
        ticketId: row.id,
        serviceId: row.service_id,
        priority: row.priority,
        createdAt: row.created_at,
        aheadCount,
      });
      estimatedWaitSeconds = eta.estimatedWaitSeconds;
    }

    return {
      ticketId: row.id,
      ticketNumber: row.ticket_number,
      serviceId: row.service_id,
      serviceName: row.service_name,
      status: row.status as TicketStatus,
      position,
      aheadCount,
      estimatedWaitSeconds,
      issuedAt: row.issued_at,
    };
  }

  private async ensureActiveCounterSession(
    tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
    counterId: string,
    operatorUserId: string
  ) {
    const counter = await tx.counter.findUnique({
      where: { id: counterId },
    });

    if (!counter) {
      throw new NotFoundError(`Counter with ID '${counterId}' not found`);
    }

    if (!counter.isActive) {
      throw new BadRequestError(`Counter '${counter.name}' is inactive`);
    }

    let activeSession = await tx.counterSession.findFirst({
      where: {
        counterId,
        isActive: true,
        endedAt: null,
      },
      include: {
        counter: true,
      },
    });

    if (!activeSession) {
      activeSession = await tx.counterSession.create({
        data: {
          counterId,
          userId: operatorUserId,
          openedAt: new Date(),
          isActive: true,
        },
        include: {
          counter: true,
        },
      });
    }

    return activeSession;
  }

  /**
   * Concurrency-safe "Call Next" operation using SELECT ... FOR UPDATE SKIP LOCKED.
   * Atomically acquires the next waiting ticket and assigns it to the operator's active counter.
   */
  async callNextTicket(
    operatorUserId: string,
    counterId: string,
    serviceId?: string
  ): Promise<TicketDTO | null> {
    const ticket = await prisma.$transaction(
      async (tx) => {
        // 1. Ensure counter is active and has an operational CounterSession
        const activeSession = await this.ensureActiveCounterSession(
          tx,
          counterId,
          operatorUserId
        );

        // 2. Ensure counter does not already have an unfinished ticket (CALLED or SERVING)
        const unfinishedTicket = await tx.ticket.findFirst({
          where: {
            counterId,
            status: { in: ['CALLED', 'SERVING'] },
          },
        });

        if (unfinishedTicket) {
          throw new ConflictError(
            `Counter '${activeSession.counter.name}' already has an active ticket (${unfinishedTicket.ticketNumber}) in ${unfinishedTicket.status} state. Complete or skip it before calling next.`
          );
        }

        // 3. Select next waiting ticket with FOR UPDATE SKIP LOCKED
        let nextWaiting: Array<{ id: string }>;
        if (serviceId) {
          nextWaiting = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM "tickets"
            WHERE service_id = ${serviceId} AND status = 'WAITING'
            ORDER BY priority DESC, created_at ASC
            LIMIT 1
            FOR UPDATE SKIP LOCKED
          `;
        } else {
          nextWaiting = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM "tickets"
            WHERE status = 'WAITING'
            ORDER BY priority DESC, created_at ASC
            LIMIT 1
            FOR UPDATE SKIP LOCKED
          `;
        }

        if (!nextWaiting || nextWaiting.length === 0) {
          return null;
        }

        const targetId = nextWaiting[0].id;

        // 4. Update status to CALLED, assign counter, set calledAt
        const updated = await tx.ticket.update({
          where: { id: targetId },
          data: {
            status: 'CALLED',
            counterId,
            calledAt: new Date(),
          },
          include: {
            service: {
              select: {
                id: true,
                code: true,
                name: true,
                prefix: true,
                avgDurationMinutes: true,
              },
            },
            counter: {
              select: {
                id: true,
                counterNumber: true,
                name: true,
              },
            },
          },
        });

        await createTicketNotificationJobs(tx, updated.id, NotificationEventType.TICKET_CALLED);
        return {
          id: updated.id,
          ticketNumber: updated.ticketNumber,
          serviceId: updated.serviceId,
          counterId: updated.counterId,
          userId: updated.userId,
          status: updated.status as TicketStatus,
          priority: updated.priority,
          qrCode: updated.qrCode,
          issuedAt: updated.issuedAt,
          calledAt: updated.calledAt,
          servedAt: updated.servedAt,
          completedAt: updated.completedAt,
          cancelledAt: updated.cancelledAt,
          estimatedWaitSeconds: updated.estimatedWaitSeconds,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
          service: updated.service,
          counter: updated.counter,
        };
      },
      { maxWait: 25000, timeout: 45000 }
    );

    // Emit event strictly after transaction commit if a ticket was called
    if (ticket) {
      eventBus.emit(REALTIME_EVENTS.TICKET_UPDATED, {
        ticket,
        action: 'CALLED',
      });
      void this.emitQueueState(ticket.serviceId);
    }

    return ticket;
  }

  /**
   * Transition ticket from CALLED to SERVING.
   */
  async serveTicket(
    operatorUserId: string,
    ticketId: string,
    counterId: string
  ): Promise<TicketDTO> {
    const ticket = await prisma.$transaction(
      async (tx) => {
        // 1. Ensure counter is active and has an operational CounterSession
        await this.ensureActiveCounterSession(
          tx,
          counterId,
          operatorUserId
        );

        // 2. Lock ticket and verify ownership and state
        const tickets = await tx.$queryRaw<
          Array<{ id: string; status: string; counter_id: string | null }>
        >`SELECT id, status, counter_id FROM "tickets" WHERE id = ${ticketId} FOR UPDATE`;

        if (!tickets || tickets.length === 0) {
          throw new NotFoundError(`Ticket with ID '${ticketId}' not found`);
        }

        const t = tickets[0];

        if (t.counter_id !== counterId) {
          throw new ConflictError(`Ticket is assigned to another counter or unassigned`);
        }

        if (t.status !== 'CALLED') {
          throw new ConflictError(
            `Cannot serve ticket in '${t.status}' state. Must be 'CALLED'.`
          );
        }

        // 3. Ensure counter doesn't already have another ticket in SERVING state
        const alreadyServing = await tx.ticket.findFirst({
          where: {
            counterId,
            status: 'SERVING',
            id: { not: ticketId },
          },
        });

        if (alreadyServing) {
          throw new ConflictError(
            `Counter already has an active serving ticket (${alreadyServing.ticketNumber})`
          );
        }

        // 4. Update ticket to SERVING
        const served = await tx.ticket.update({
          where: { id: ticketId },
          data: {
            status: 'SERVING',
            servedAt: new Date(),
          },
          include: {
            service: {
              select: {
                id: true,
                code: true,
                name: true,
                prefix: true,
                avgDurationMinutes: true,
              },
            },
            counter: {
              select: {
                id: true,
                counterNumber: true,
                name: true,
              },
            },
          },
        });

        return {
          id: served.id,
          ticketNumber: served.ticketNumber,
          serviceId: served.serviceId,
          counterId: served.counterId,
          userId: served.userId,
          status: served.status as TicketStatus,
          priority: served.priority,
          qrCode: served.qrCode,
          issuedAt: served.issuedAt,
          calledAt: served.calledAt,
          servedAt: served.servedAt,
          completedAt: served.completedAt,
          cancelledAt: served.cancelledAt,
          estimatedWaitSeconds: served.estimatedWaitSeconds,
          createdAt: served.createdAt,
          updatedAt: served.updatedAt,
          service: served.service,
          counter: served.counter,
        };
      },
      { maxWait: 25000, timeout: 45000 }
    );

    // Emit event strictly after transaction commit
    eventBus.emit(REALTIME_EVENTS.TICKET_UPDATED, {
      ticket,
      action: 'SERVING',
    });
    void this.emitQueueState(ticket.serviceId);

    return ticket;
  }

  /**
   * Transition ticket from SERVING to COMPLETED.
   */
  async completeTicket(
    operatorUserId: string,
    ticketId: string,
    counterId: string
  ): Promise<TicketDTO> {
    const ticket = await prisma.$transaction(
      async (tx) => {
        // 1. Ensure counter is active and has an operational CounterSession
        await this.ensureActiveCounterSession(
          tx,
          counterId,
          operatorUserId
        );

        // 2. Lock ticket and verify ownership and state
        const tickets = await tx.$queryRaw<
          Array<{ id: string; status: string; counter_id: string | null }>
        >`SELECT id, status, counter_id FROM "tickets" WHERE id = ${ticketId} FOR UPDATE`;

        if (!tickets || tickets.length === 0) {
          throw new NotFoundError(`Ticket with ID '${ticketId}' not found`);
        }

        const t = tickets[0];

        if (t.counter_id !== counterId) {
          throw new ConflictError(`Ticket is assigned to another counter`);
        }

        if (t.status !== 'SERVING') {
          throw new ConflictError(
            `Cannot complete ticket in '${t.status}' state. Must be 'SERVING'.`
          );
        }

        // 3. Update ticket to COMPLETED
        const completed = await tx.ticket.update({
          where: { id: ticketId },
          data: {
            status: 'COMPLETED',
            completedAt: new Date(),
          },
          include: {
            service: {
              select: {
                id: true,
                code: true,
                name: true,
                prefix: true,
                avgDurationMinutes: true,
              },
            },
            counter: {
              select: {
                id: true,
                counterNumber: true,
                name: true,
              },
            },
          },
        });

        await createTicketNotificationJobs(tx, completed.id, NotificationEventType.TICKET_COMPLETED);
        return {
          id: completed.id,
          ticketNumber: completed.ticketNumber,
          serviceId: completed.serviceId,
          counterId: completed.counterId,
          userId: completed.userId,
          status: completed.status as TicketStatus,
          priority: completed.priority,
          qrCode: completed.qrCode,
          issuedAt: completed.issuedAt,
          calledAt: completed.calledAt,
          servedAt: completed.servedAt,
          completedAt: completed.completedAt,
          cancelledAt: completed.cancelledAt,
          estimatedWaitSeconds: completed.estimatedWaitSeconds,
          createdAt: completed.createdAt,
          updatedAt: completed.updatedAt,
          service: completed.service,
          counter: completed.counter,
        };
      },
      { maxWait: 25000, timeout: 45000 }
    );

    // Emit event strictly after transaction commit
    eventBus.emit(REALTIME_EVENTS.TICKET_UPDATED, {
      ticket,
      action: 'COMPLETED',
    });
    void this.emitQueueState(ticket.serviceId);

    return ticket;
  }

  /**
   * Transition ticket from CALLED to NO_SHOW (skip).
   */
  async skipTicket(
    operatorUserId: string,
    ticketId: string,
    counterId: string
  ): Promise<TicketDTO> {
    const ticket = await prisma.$transaction(
      async (tx) => {
        // 1. Ensure counter is active and has an operational CounterSession
        await this.ensureActiveCounterSession(
          tx,
          counterId,
          operatorUserId
        );

        // 2. Lock ticket and verify ownership and state
        const tickets = await tx.$queryRaw<
          Array<{ id: string; status: string; counter_id: string | null }>
        >`SELECT id, status, counter_id FROM "tickets" WHERE id = ${ticketId} FOR UPDATE`;

        if (!tickets || tickets.length === 0) {
          throw new NotFoundError(`Ticket with ID '${ticketId}' not found`);
        }

        const t = tickets[0];

        if (t.counter_id !== counterId) {
          throw new ConflictError(`Ticket is assigned to another counter`);
        }

        if (t.status !== 'CALLED') {
          throw new ConflictError(
            `Cannot skip ticket in '${t.status}' state. Must be 'CALLED'.`
          );
        }

        // 3. Update ticket to NO_SHOW
        const skipped = await tx.ticket.update({
          where: { id: ticketId },
          data: {
            status: 'NO_SHOW',
          },
          include: {
            service: {
              select: {
                id: true,
                code: true,
                name: true,
                prefix: true,
                avgDurationMinutes: true,
              },
            },
            counter: {
              select: {
                id: true,
                counterNumber: true,
                name: true,
              },
            },
          },
        });

        return {
          id: skipped.id,
          ticketNumber: skipped.ticketNumber,
          serviceId: skipped.serviceId,
          counterId: skipped.counterId,
          userId: skipped.userId,
          status: skipped.status as TicketStatus,
          priority: skipped.priority,
          qrCode: skipped.qrCode,
          issuedAt: skipped.issuedAt,
          calledAt: skipped.calledAt,
          servedAt: skipped.servedAt,
          completedAt: skipped.completedAt,
          cancelledAt: skipped.cancelledAt,
          estimatedWaitSeconds: skipped.estimatedWaitSeconds,
          createdAt: skipped.createdAt,
          updatedAt: skipped.updatedAt,
          service: skipped.service,
          counter: skipped.counter,
        };
      },
      { maxWait: 25000, timeout: 45000 }
    );

    // Emit event strictly after transaction commit
    eventBus.emit(REALTIME_EVENTS.TICKET_UPDATED, {
      ticket,
      action: 'SKIPPED',
    });
    void this.emitQueueState(ticket.serviceId);

    return ticket;
  }

  /**
   * Transition ticket from WAITING or CALLED to CANCELLED.
   * Supports lookup by database UUID or human-facing ticketNumber.
   */
  async cancelTicket(
    identifier: string,
    actor: { id: string; role: UserRole }
  ): Promise<TicketDTO> {
    const cleanId = identifier.trim();

    const ticket = await prisma.$transaction(
      async (tx) => {
        const tickets = await tx.$queryRaw<
          Array<{ id: string; status: string; user_id: string | null }>
        >`
          SELECT id, status, user_id FROM "tickets"
          WHERE id = ${cleanId} OR UPPER(ticket_number) = UPPER(${cleanId})
          ORDER BY created_at DESC
          LIMIT 1
          FOR UPDATE
        `;

        if (!tickets || tickets.length === 0) {
          throw new NotFoundError(`Ticket with ID '${identifier}' not found`);
        }

        const t = tickets[0];
        this.assertTicketAccess(t.user_id, actor);

        if (t.status !== 'WAITING' && t.status !== 'CALLED') {
          throw new ConflictError(
            `Cannot cancel ticket in '${t.status}' state. Only WAITING or CALLED tickets can be cancelled.`
          );
        }

        const cancelled = await tx.ticket.update({
          where: { id: t.id },
          data: {
            status: 'CANCELLED',
            cancelledAt: new Date(),
          },
          include: {
            service: {
              select: {
                id: true,
                code: true,
                name: true,
                prefix: true,
                avgDurationMinutes: true,
              },
            },
            counter: {
              select: {
                id: true,
                counterNumber: true,
                name: true,
              },
            },
          },
        });

        return {
          id: cancelled.id,
          ticketNumber: cancelled.ticketNumber,
          serviceId: cancelled.serviceId,
          counterId: cancelled.counterId,
          userId: cancelled.userId,
          status: cancelled.status as TicketStatus,
          priority: cancelled.priority,
          qrCode: cancelled.qrCode,
          issuedAt: cancelled.issuedAt,
          calledAt: cancelled.calledAt,
          servedAt: cancelled.servedAt,
          completedAt: cancelled.completedAt,
          cancelledAt: cancelled.cancelledAt,
          estimatedWaitSeconds: cancelled.estimatedWaitSeconds,
          createdAt: cancelled.createdAt,
          updatedAt: cancelled.updatedAt,
          service: cancelled.service,
          counter: cancelled.counter,
        };
      },
      { maxWait: 25000, timeout: 45000 }
    );

    // Emit event strictly after transaction commit
    eventBus.emit(REALTIME_EVENTS.TICKET_UPDATED, {
      ticket,
      action: 'CANCELLED',
    });
    void this.emitQueueState(ticket.serviceId);

    return ticket;
  }
}

export const queueService = new QueueService();
