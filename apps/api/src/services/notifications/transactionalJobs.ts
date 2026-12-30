import { NotificationChannel, NotificationEventType, NotificationJobStatus } from '@gatimaan/shared';
import { prisma } from '../../db/client.js';
import { config } from '../../config/env.js';
import { isDeliverableEmail } from './piiMask.js';

type Transaction = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

// Store delivery jobs in the same transaction as the ticket transition.
export async function createTicketNotificationJobs(tx: Transaction, ticketId: string, event: NotificationEventType): Promise<void> {
  const ticket = await tx.ticket.findUniqueOrThrow({
    where: { id: ticketId },
    include: { service: true, counter: true, user: true },
  });
  const rawEmail = ticket.contactEmail ?? ticket.user?.email ?? null;
  const email = isDeliverableEmail(rawEmail) ? rawEmail.trim().toLowerCase() : null;
  const number = ticket.ticketNumber;
  const service = ticket.service.name;
  const tracking = `${config.appBaseUrl}/ticket/${ticket.id}`;
  const counter = ticket.counter ? `Counter ${ticket.counter.counterNumber}` : 'the designated counter';

  const messages = event === NotificationEventType.TICKET_ISSUED
    ? [
      { channel: NotificationChannel.EMAIL, recipient: email, subject: `GATIMAAN Token ${number} Confirmed — ${service}`, message: `Your digital queue token has been issued.\n\nToken Number: ${number}\nService: ${service}\nTrack Live Status: ${tracking}\n\nYou will receive an email when it is your turn.` },
    ]
    : event === NotificationEventType.TICKET_CALLED
      ? [{ channel: NotificationChannel.EMAIL, recipient: email, subject: `GATIMAAN: Your turn — Token ${number}`, message: `It is your turn!\n\nToken Number: ${number}\nService: ${service}\nPlease proceed to ${counter}.` }]
      : [
        { channel: NotificationChannel.EMAIL, recipient: email, subject: `GATIMAAN Service Completed — Token ${number}`, message: `Your service has been completed.\n\nToken Number: ${number}\nService: ${service}\n\nThank you for using GATIMAAN.` },
      ];

  await tx.notificationJob.createMany({ data: messages.map((item) => ({
    ticketId: ticket.id, userId: ticket.userId, eventType: event,
    ...item, idempotencyKey: `ticket:${ticket.id}:${event}:${item.channel}`,
    status: item.recipient ? NotificationJobStatus.PENDING : NotificationJobStatus.FAILED,
    lastError: item.recipient ? null : 'Missing citizen email address',
  })), skipDuplicates: true });
}
