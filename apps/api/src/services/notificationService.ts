import {
  NotificationDTO,
  NotificationChannel,
  NotificationStatus,
  REALTIME_EVENTS,
  TicketDTO,
  TicketStatus,
} from '@gatimaan/shared';
import { and, asc, desc, eq, ilike, isNotNull } from 'drizzle-orm';
import { drizzleDb } from '../db/client.js';
import { notifications, tickets, users } from '../db/schema.js';
import { eventBus } from '../events/eventBus.js';
import { getActiveSmsProvider } from './sms/index.js';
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
   * Creates and persists a notification, triggers SMS dispatch if applicable,
   * and emits a real-time event on the eventBus.
   */
  async createNotification(input: CreateNotificationInput): Promise<NotificationDTO> {
    const channel = input.channel || NotificationChannel.WEB_PUSH;
    let recipient = input.recipient;

    // If recipient was not provided, attempt to lookup user's phone or email
    if (!recipient && input.userId) {
      const [user] = await drizzleDb
        .select({ phone: users.phone, email: users.email })
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);
      recipient = user?.phone || user?.email || 'in-app';
    }

    if (!recipient) {
      recipient = 'in-app';
    }

    const [createdRow] = await drizzleDb.insert(notifications).values({
        ticketId: input.ticketId || null,
        userId: input.userId || null,
        channel,
        recipient,
        message: input.message,
        status: NotificationStatus.SENT,
        read: false,
        sentAt: new Date(),
        updatedAt: new Date(),
      }).returning();

    const created = await drizzleDb.query.notifications.findFirst({
      where: eq(notifications.id, createdRow.id),
      with: { ticket: { with: { service: true, counter: true } } },
    });
    if (!created) throw new NotFoundError('Created notification could not be loaded');

    // If channel is SMS or user has a phone number, dispatch via SmsProvider
    if (channel === NotificationChannel.SMS || (recipient && /^\+?[0-9]{10,15}$/.test(recipient))) {
      try {
        const smsProvider = getActiveSmsProvider();
        await smsProvider.sendSms({
          to: recipient,
          message: input.message,
          ticketId: input.ticketId,
          userId: input.userId,
        });
      } catch (smsErr) {
        console.error('[NotificationService] SMS dispatch error:', smsErr);
      }
    }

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
   * Retrieves notifications for an authenticated user, newest first.
   */
  async getUserNotifications(
    userId: string,
    options?: { limit?: number; unreadOnly?: boolean }
  ): Promise<NotificationDTO[]> {
    const limit = options?.limit ?? 50;
    const unreadOnly = options?.unreadOnly ?? false;

    const rows = await drizzleDb.query.notifications.findMany({
      where: unreadOnly
        ? and(eq(notifications.userId, userId), eq(notifications.read, false))
        : eq(notifications.userId, userId),
      orderBy: [desc(notifications.createdAt)],
      limit,
      with: { ticket: { with: { service: true, counter: true } } },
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
    const existing = await drizzleDb.query.notifications.findFirst({
      where: and(eq(notifications.id, notificationId), eq(notifications.userId, userId)),
    });

    if (!existing) {
      throw new NotFoundError(`Notification with ID '${notificationId}' not found`);
    }

    await drizzleDb.update(notifications)
      .set({ read: true, updatedAt: new Date() })
      .where(eq(notifications.id, notificationId));
    const updated = await drizzleDb.query.notifications.findFirst({
      where: eq(notifications.id, notificationId),
      with: { ticket: { with: { service: true, counter: true } } },
    });
    if (!updated) throw new NotFoundError(`Notification with ID '${notificationId}' not found`);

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
    const result = await drizzleDb.update(notifications)
      .set({ read: true, updatedAt: new Date() })
      .where(and(eq(notifications.userId, userId), eq(notifications.read, false)))
      .returning({ id: notifications.id });

    return { count: result.length };
  }

  /**
   * Handles ticket called event: creates high-priority turn notification.
   */
  async handleTicketCalled(ticket: TicketDTO): Promise<void> {
    if (!ticket.userId) {
      return;
    }

    const counterName = ticket.counter
      ? `Counter ${ticket.counter.counterNumber}`
      : 'the designated counter';

    const message = `Your token ${ticket.ticketNumber} is now being served. Please proceed to ${counterName}.`;

    await this.createNotification({
      ticketId: ticket.id,
      userId: ticket.userId,
      message,
    });
  }

  /**
   * Handles ticket completed event: creates completion notification.
   */
  async handleTicketCompleted(ticket: TicketDTO): Promise<void> {
    if (!ticket.userId) {
      return;
    }

    const message = `Your service for token ${ticket.ticketNumber} has been completed. Thank you for using GATIMAAN.`;

    await this.createNotification({
      ticketId: ticket.id,
      userId: ticket.userId,
      message,
    });
  }

  /**
   * Evaluates approaching turn threshold (e.g. 2 people ahead) for waiting tickets in a service queue.
   * Guarantees strict deduplication by checking if an approaching notification already exists for that ticket.
   */
  async checkApproachingTurns(serviceId: string): Promise<void> {
    try {
      // Find waiting tickets for this service in FIFO order
      const waitingTickets = await drizzleDb
        .select({ id: tickets.id, ticketNumber: tickets.ticketNumber, userId: tickets.userId, serviceId: tickets.serviceId })
        .from(tickets)
        .where(and(eq(tickets.serviceId, serviceId), eq(tickets.status, TicketStatus.WAITING), isNotNull(tickets.userId)))
        .orderBy(desc(tickets.priority), asc(tickets.createdAt));

      // Position in queue is 1-indexed (aheadCount = index)
      for (let index = 0; index < waitingTickets.length; index++) {
        const aheadCount = index;
        // Threshold: exactly 2 people ahead
        if (aheadCount === 2) {
          const targetTicket = waitingTickets[index];
          if (!targetTicket.userId) continue;

          // Deduplication: check if an approaching turn notification already exists for this ticket
          const [existingApproachingNotif] = await drizzleDb.select({ id: notifications.id })
            .from(notifications)
            .where(and(eq(notifications.ticketId, targetTicket.id), ilike(notifications.message, '%almost up%')))
            .limit(1);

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
