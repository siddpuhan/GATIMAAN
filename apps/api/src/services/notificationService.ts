import {
  NotificationDTO,
  NotificationChannel,
  NotificationStatus,
  NotificationEventType,
  REALTIME_EVENTS,
  TicketDTO,
} from '@gatimaan/shared';
import { prisma } from '../db/client.js';
import { config } from '../config/env.js';
import { eventBus } from '../events/eventBus.js';
import { notificationDeliveryService } from './notificationDeliveryService.js';
import { isDeliverableEmail, isDeliverablePhone } from './notifications/piiMask.js';
import { NotFoundError } from '../errors/appErrors.js';

export interface CreateNotificationInput {
  ticketId?: string | null;
  userId?: string | null;
  channel?: NotificationChannel;
  recipient?: string;
  message: string;
}

export class NotificationService {
  /**
   * Resolves deliverable phone and email for a ticket from per-ticket contact fields
   * first, falling back to the associated user profile.
   */
  private async resolveTicketContacts(ticket: TicketDTO): Promise<{
    phone: string | null;
    email: string | null;
    serviceName: string;
  }> {
    const dbTicket = await prisma.ticket.findUnique({
      where: { id: ticket.id },
      select: {
        contactPhone: true,
        contactEmail: true,
        service: { select: { name: true } },
        user: { select: { phone: true, email: true } },
      },
    });

    const rawPhone = ticket.contactPhone ?? dbTicket?.contactPhone ?? dbTicket?.user?.phone ?? null;
    const rawEmail = ticket.contactEmail ?? dbTicket?.contactEmail ?? dbTicket?.user?.email ?? null;

    return {
      phone: isDeliverablePhone(rawPhone) ? rawPhone.trim() : null,
      email: isDeliverableEmail(rawEmail) ? rawEmail.trim().toLowerCase() : null,
      serviceName: ticket.service?.name || dbTicket?.service?.name || 'Public Service',
    };
  }

  /**
   * Creates and persists an in-app notification, and emits a real-time event on the eventBus.
   */
  async createNotification(input: CreateNotificationInput): Promise<NotificationDTO> {
    const channel = input.channel || NotificationChannel.WEB_PUSH;
    let recipient = input.recipient;

    // If recipient was not provided, attempt to lookup user's phone or email
    if (!recipient && input.userId) {
      const user = await prisma.user.findUnique({
        where: { id: input.userId },
        select: { phone: true, email: true },
      });
      recipient = user?.phone || user?.email || 'in-app';
    }

    if (!recipient) {
      recipient = 'in-app';
    }

    const created = await prisma.notification.create({
      data: {
        ticketId: input.ticketId || null,
        userId: input.userId || null,
        channel,
        recipient,
        message: input.message,
        status: NotificationStatus.SENT,
        read: false,
        sentAt: new Date(),
      },
      include: {
        ticket: {
          include: {
            service: true,
            counter: true,
          },
        },
      },
    });

    const notificationDTO: NotificationDTO = {
      id: created.id,
      ticketId: created.ticketId,
      userId: created.userId,
      channel: created.channel as NotificationChannel,
      recipient: created.recipient,
      message: created.message,
      status: created.status as NotificationStatus,
      read: created.read,
      sentAt: created.sentAt,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      ticket: created.ticket ? (created.ticket as unknown as TicketDTO) : null,
    };

    // Broadcast over in-process eventBus
    eventBus.emit(REALTIME_EVENTS.NOTIFICATION_CREATED, {
      notification: notificationDTO,
    });

    return notificationDTO;
  }

  /**
   * Retrieves in-app notifications for an authenticated user, newest first.
   */
  async getUserNotifications(
    userId: string,
    options?: { limit?: number; unreadOnly?: boolean }
  ): Promise<NotificationDTO[]> {
    const limit = options?.limit ?? 50;
    const unreadOnly = options?.unreadOnly ?? false;

    const rows = await prisma.notification.findMany({
      where: {
        userId,
        ...(unreadOnly ? { read: false } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        ticket: {
          include: {
            service: true,
            counter: true,
          },
        },
      },
    });

    return rows.map((r) => ({
      id: r.id,
      ticketId: r.ticketId,
      userId: r.userId,
      channel: r.channel as NotificationChannel,
      recipient: r.recipient,
      message: r.message,
      status: r.status as NotificationStatus,
      read: r.read,
      sentAt: r.sentAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      ticket: r.ticket ? (r.ticket as unknown as TicketDTO) : null,
    }));
  }

  /**
   * Marks a specific notification as read.
   */
  async markAsRead(notificationId: string, userId: string): Promise<NotificationDTO> {
    const existing = await prisma.notification.findFirst({
      where: {
        id: notificationId,
        userId,
      },
      include: {
        ticket: {
          include: {
            service: true,
            counter: true,
          },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError(`Notification with ID '${notificationId}' not found`);
    }

    const updated = await prisma.notification.update({
      where: { id: notificationId },
      data: { read: true },
      include: {
        ticket: {
          include: {
            service: true,
            counter: true,
          },
        },
      },
    });

    return {
      id: updated.id,
      ticketId: updated.ticketId,
      userId: updated.userId,
      channel: updated.channel as NotificationChannel,
      recipient: updated.recipient,
      message: updated.message,
      status: updated.status as NotificationStatus,
      read: updated.read,
      sentAt: updated.sentAt,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
      ticket: updated.ticket ? (updated.ticket as unknown as TicketDTO) : null,
    };
  }

  /**
   * Marks all unread notifications for a user as read.
   */
  async markAllAsRead(userId: string): Promise<{ count: number }> {
    const result = await prisma.notification.updateMany({
      where: {
        userId,
        read: false,
      },
      data: {
        read: true,
      },
    });

    return { count: result.count };
  }

  /**
   * Handles ticket created event: enqueues durable SMS and email confirmations
   * with ticket number, service name, and tracking link.
   */
  async handleTicketIssued(ticket: TicketDTO): Promise<void> {
    try {
      const { phone, email, serviceName } = await this.resolveTicketContacts(ticket);
      const trackingUrl = `${config.appBaseUrl}/ticket/${ticket.id}`;

      const smsMessage = `GATIMAAN: Token ${ticket.ticketNumber} for ${serviceName} is confirmed. Track live status: ${trackingUrl}`;
      const emailSubject = `GATIMAAN Token ${ticket.ticketNumber} Confirmed — ${serviceName}`;
      const emailText = [
        `Your digital queue token has been issued.`,
        ``,
        `Token Number: ${ticket.ticketNumber}`,
        `Service: ${serviceName}`,
        `Track Live Status: ${trackingUrl}`,
        ``,
        `You will receive an SMS alert when it is your turn.`,
      ].join('\n');

      await Promise.all([
        notificationDeliveryService.enqueueJob({
          ticketId: ticket.id,
          userId: ticket.userId,
          eventType: NotificationEventType.TICKET_ISSUED,
          channel: NotificationChannel.SMS,
          recipient: phone,
          message: smsMessage,
          idempotencyKey: `ticket:${ticket.id}:TICKET_ISSUED:SMS`,
        }),
        notificationDeliveryService.enqueueJob({
          ticketId: ticket.id,
          userId: ticket.userId,
          eventType: NotificationEventType.TICKET_ISSUED,
          channel: NotificationChannel.EMAIL,
          recipient: email,
          subject: emailSubject,
          message: emailText,
          idempotencyKey: `ticket:${ticket.id}:TICKET_ISSUED:EMAIL`,
        }),
      ]);

      void notificationDeliveryService.processDueJobs();
    } catch (err) {
      console.error('[NotificationService] Error handling ticket issued:', err instanceof Error ? err.message : err);
    }
  }

  /**
   * Handles ticket called event:
   * 1. Keeps existing in-app WEB_PUSH alert working.
   * 2. Enqueues an SMS with ticket number and counter.
   * 3. Does NOT send a turn email.
   */
  async handleTicketCalled(ticket: TicketDTO): Promise<void> {
    try {
      const counterName = ticket.counter
        ? `Counter ${ticket.counter.counterNumber}`
        : 'the designated counter';

      if (ticket.userId) {
        const inAppMessage = `Your token ${ticket.ticketNumber} is now being served. Please proceed to ${counterName}.`;
        await this.createNotification({
          ticketId: ticket.id,
          userId: ticket.userId,
          message: inAppMessage,
        });
      }

      const { phone } = await this.resolveTicketContacts(ticket);
      const smsMessage = `GATIMAAN: It is your turn! Token ${ticket.ticketNumber} has been called. Please proceed to ${counterName}.`;

      await notificationDeliveryService.enqueueJob({
        ticketId: ticket.id,
        userId: ticket.userId,
        eventType: NotificationEventType.TICKET_CALLED,
        channel: NotificationChannel.SMS,
        recipient: phone,
        message: smsMessage,
        idempotencyKey: `ticket:${ticket.id}:TICKET_CALLED:SMS`,
      });

      void notificationDeliveryService.processDueJobs();
    } catch (err) {
      console.error('[NotificationService] Error handling ticket called:', err instanceof Error ? err.message : err);
    }
  }

  /**
   * Handles ticket completed event:
   * 1. Keeps existing in-app WEB_PUSH alert working.
   * 2. Enqueues completion confirmation by SMS and EMAIL.
   */
  async handleTicketCompleted(ticket: TicketDTO): Promise<void> {
    try {
      if (ticket.userId) {
        const inAppMessage = `Your service for token ${ticket.ticketNumber} has been completed. Thank you for using GATIMAAN.`;
        await this.createNotification({
          ticketId: ticket.id,
          userId: ticket.userId,
          message: inAppMessage,
        });
      }

      const { phone, email, serviceName } = await this.resolveTicketContacts(ticket);
      const smsMessage = `GATIMAAN: Your service for token ${ticket.ticketNumber} (${serviceName}) has been completed. Thank you for using GATIMAAN.`;
      const emailSubject = `GATIMAAN Service Completed — Token ${ticket.ticketNumber}`;
      const emailText = [
        `Your service has been completed.`,
        ``,
        `Token Number: ${ticket.ticketNumber}`,
        `Service: ${serviceName}`,
        ``,
        `Thank you for using GATIMAAN.`,
      ].join('\n');

      await Promise.all([
        notificationDeliveryService.enqueueJob({
          ticketId: ticket.id,
          userId: ticket.userId,
          eventType: NotificationEventType.TICKET_COMPLETED,
          channel: NotificationChannel.SMS,
          recipient: phone,
          message: smsMessage,
          idempotencyKey: `ticket:${ticket.id}:TICKET_COMPLETED:SMS`,
        }),
        notificationDeliveryService.enqueueJob({
          ticketId: ticket.id,
          userId: ticket.userId,
          eventType: NotificationEventType.TICKET_COMPLETED,
          channel: NotificationChannel.EMAIL,
          recipient: email,
          subject: emailSubject,
          message: emailText,
          idempotencyKey: `ticket:${ticket.id}:TICKET_COMPLETED:EMAIL`,
        }),
      ]);

      void notificationDeliveryService.processDueJobs();
    } catch (err) {
      console.error('[NotificationService] Error handling ticket completed:', err instanceof Error ? err.message : err);
    }
  }

  /**
   * Evaluates approaching turn threshold (e.g. 2 people ahead) for waiting tickets in a service queue.
   * Guarantees strict deduplication by checking if an approaching notification already exists for that ticket.
   */
  async checkApproachingTurns(serviceId: string): Promise<void> {
    try {
      // Find waiting tickets for this service in FIFO order
      const waitingTickets = await prisma.ticket.findMany({
        where: {
          serviceId,
          status: 'WAITING',
          userId: { not: null },
        },
        orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          ticketNumber: true,
          userId: true,
          serviceId: true,
        },
      });

      // Position in queue is 1-indexed (aheadCount = index)
      for (let index = 0; index < waitingTickets.length; index++) {
        const aheadCount = index;
        // Threshold: exactly 2 people ahead
        if (aheadCount === 2) {
          const targetTicket = waitingTickets[index];
          if (!targetTicket.userId) continue;

          // Deduplication: check if an approaching turn notification already exists for this ticket
          const existingApproachingNotif = await prisma.notification.findFirst({
            where: {
              ticketId: targetTicket.id,
              message: { contains: 'almost up' },
            },
          });

          if (!existingApproachingNotif) {
            const message = `You're almost up. There are 2 people ahead of you for token ${targetTicket.ticketNumber}.`;
            await this.createNotification({
              ticketId: targetTicket.id,
              userId: targetTicket.userId,
              message,
            });
          }
        }
      }
    } catch (err) {
      console.error(`[NotificationService] Error checking approaching turns for service ${serviceId}:`, err);
    }
  }
}

export const notificationService = new NotificationService();
