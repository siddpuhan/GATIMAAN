import {
  NotificationChannel,
  NotificationEventType,
  NotificationJobDTO,
  NotificationJobStatus,
  GetNotificationJobsQueryInput,
} from '@gatimaan/shared';
import { prisma } from '../db/client.js';
import { getActiveSmsProvider } from './sms/index.js';
import { getActiveEmailProvider } from './email/index.js';
import { maskRecipient } from './notifications/piiMask.js';
import { ConflictError, NotFoundError } from '../errors/appErrors.js';

export interface EnqueueNotificationJobInput {
  ticketId?: string | null;
  userId?: string | null;
  eventType: NotificationEventType;
  channel: NotificationChannel;
  recipient: string | null;
  subject?: string | null;
  message: string;
  idempotencyKey: string;
  maxAttempts?: number;
  missingRecipientError?: string;
}

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  // Strip any potential Bearer tokens or URLs with credentials
  return raw
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/https?:\/\/[^@\s]+@/gi, 'https://[REDACTED]@')
    .slice(0, 500);
}

export class NotificationDeliveryService {
  private pollTimer: NodeJS.Timeout | null = null;
  private activeRun: Promise<number> | null = null;
  private rerunRequested = false;
  private baseRetryDelayMs = 2000;

  setBaseRetryDelayMsForTest(delayMs: number): void {
    this.baseRetryDelayMs = delayMs;
  }

  /**
   * Persists a durable notification delivery job in PostgreSQL.
   * Deduplicates using the unique idempotencyKey.
   * If recipient is missing, records FAILED immediately without claiming SENT.
   */
  async enqueueJob(input: EnqueueNotificationJobInput): Promise<NotificationJobDTO> {
    const hasRecipient = Boolean(input.recipient && input.recipient.trim().length > 0);
    const initialStatus = hasRecipient
      ? NotificationJobStatus.PENDING
      : NotificationJobStatus.FAILED;
    const initialError = hasRecipient
      ? null
      : input.missingRecipientError ||
        (input.channel === NotificationChannel.SMS
          ? 'Missing citizen phone number'
          : 'Missing citizen email address');

    try {
      const created = await prisma.notificationJob.create({
        data: {
          ticketId: input.ticketId || null,
          userId: input.userId || null,
          eventType: input.eventType,
          channel: input.channel,
          recipient: hasRecipient ? input.recipient!.trim() : null,
          subject: input.subject || null,
          message: input.message,
          idempotencyKey: input.idempotencyKey,
          status: initialStatus,
          attempts: 0,
          maxAttempts: input.maxAttempts ?? 3,
          nextAttemptAt: new Date(),
          lastError: initialError,
        },
        include: {
          ticket: {
            select: {
              ticketNumber: true,
              service: { select: { name: true } },
            },
          },
        },
      });

      return this.toDTO(created);
    } catch (err: unknown) {
      // Unique constraint violation on idempotencyKey: return existing job
      const code = (err as { code?: string })?.code;
      if (code === 'P2002') {
        const existing = await prisma.notificationJob.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          include: {
            ticket: {
              select: {
                ticketNumber: true,
                service: { select: { name: true } },
              },
            },
          },
        });
        if (existing) {
          return this.toDTO(existing);
        }
      }
      throw err;
    }
  }

  /**
   * Claims and attempts delivery of a single due PENDING job.
   * Never marks SENT before the provider confirms acceptance.
   */
  async processJob(jobId: string): Promise<NotificationJobDTO | null> {
    const now = new Date();

    const claimed = await prisma.notificationJob.updateMany({
      where: {
        id: jobId,
        status: NotificationJobStatus.PENDING,
        channel: NotificationChannel.EMAIL,
        nextAttemptAt: { lte: now },
      },
      data: {
        status: NotificationJobStatus.PROCESSING,
      },
    });

    if (claimed.count === 0) {
      return null;
    }

    const job = await prisma.notificationJob.findUnique({
      where: { id: jobId },
      include: {
        ticket: {
          select: {
            ticketNumber: true,
            service: { select: { name: true } },
          },
        },
      },
    });

    if (!job) {
      return null;
    }

    if ([NotificationEventType.APPOINTMENT_REMINDER, NotificationEventType.APPOINTMENT_BOOKED, NotificationEventType.APPOINTMENT_RESCHEDULED].includes(job.eventType as NotificationEventType)) {
      const parts = job.idempotencyKey.split(':');
      const appointment = parts.length === 5 && parts[0] === 'appointment'
        ? await prisma.appointment.findUnique({ where: { id: parts[1] }, include: { slot: true } }) : null;
      // Legacy confirmation jobs have no slot ID; retain their existing behavior.
      if ((job.eventType === NotificationEventType.APPOINTMENT_REMINDER || parts.length === 5) && (!appointment || appointment.status !== 'BOOKED' || appointment.slotId !== parts[3] || (job.eventType === NotificationEventType.APPOINTMENT_REMINDER && appointment.slot.startsAt <= now))) {
        const cancelled = await prisma.notificationJob.update({ where: { id: job.id }, data: { status: NotificationJobStatus.FAILED, lastError: 'Notification no longer applies to this appointment' },
          include: { ticket: { select: { ticketNumber: true, service: { select: { name: true } } } } } });
        return this.toDTO(cancelled);
      }
    }

    if (!job.recipient) {
      const failed = await prisma.notificationJob.update({
        where: { id: job.id },
        data: {
          status: NotificationJobStatus.FAILED,
          lastError:
            job.channel === NotificationChannel.SMS
              ? 'Missing citizen phone number'
              : 'Missing citizen email address',
        },
        include: {
          ticket: {
            select: {
              ticketNumber: true,
              service: { select: { name: true } },
            },
          },
        },
      });
      return this.toDTO(failed);
    }

    const nextAttempts = job.attempts + 1;
    let providerName = 'UNKNOWN';
    let success = false;
    let messageId: string | undefined;
    let errorMessage: string | undefined;
    let isTransientError = true;

    try {
      if (job.channel === NotificationChannel.SMS) {
        const smsProvider = getActiveSmsProvider();
        providerName = smsProvider.name;
        const result = await smsProvider.sendSms({
          to: job.recipient,
          message: job.message,
          ticketId: job.ticketId,
          userId: job.userId,
          idempotencyKey: job.idempotencyKey,
        });
        success = result.success;
        messageId = result.messageId;
        errorMessage = result.error;
        isTransientError = result.isTransientError ?? true;
      } else if (job.channel === NotificationChannel.EMAIL) {
        const emailProvider = getActiveEmailProvider();
        providerName = emailProvider.name;
        const result = await emailProvider.sendEmail({
          to: job.recipient,
          subject: job.subject || 'GATIMAAN Queue Notification',
          text: job.message,
          ticketId: job.ticketId,
          userId: job.userId,
          idempotencyKey: job.idempotencyKey,
        });
        success = result.success;
        messageId = result.messageId;
        errorMessage = result.error;
        isTransientError = result.isTransientError ?? true;
      } else {
        providerName = 'UNSUPPORTED';
        success = false;
        isTransientError = false;
        errorMessage = `Unsupported delivery channel: ${job.channel}`;
      }
    } catch (err) {
      success = false;
      isTransientError = true;
      errorMessage = sanitizeErrorMessage(err);
    }

    if (success) {
      const sent = await prisma.notificationJob.update({
        where: { id: job.id },
        data: {
          status: NotificationJobStatus.SENT,
          attempts: nextAttempts,
          providerName,
          providerMessageId: messageId || null,
          lastError: null,
          sentAt: new Date(),
        },
        include: {
          ticket: {
            select: {
              ticketNumber: true,
              service: { select: { name: true } },
            },
          },
        },
      });
      return this.toDTO(sent);
    }

    const canRetry = isTransientError && nextAttempts < job.maxAttempts;
    const backoffMs = this.baseRetryDelayMs * Math.pow(2, Math.max(0, nextAttempts - 1));
    const safeError = errorMessage ? sanitizeErrorMessage(errorMessage) : 'Provider delivery failed';

    const updated = await prisma.notificationJob.update({
      where: { id: job.id },
      data: {
        status: canRetry ? NotificationJobStatus.PENDING : NotificationJobStatus.FAILED,
        attempts: nextAttempts,
        nextAttemptAt: canRetry ? new Date(Date.now() + backoffMs) : job.nextAttemptAt,
        providerName,
        lastError: safeError,
      },
      include: {
        ticket: {
          select: {
            ticketNumber: true,
            service: { select: { name: true } },
          },
        },
      },
    });

    return this.toDTO(updated);
  }

  /**
   * Processes all due PENDING notification jobs in PostgreSQL.
   */
  async processDueJobs(limit = 20): Promise<number> {
    if (this.activeRun) {
      this.rerunRequested = true;
      return this.activeRun;
    }

    this.activeRun = (async () => {
      let processedCount = 0;
      try {
        do {
          this.rerunRequested = false;
          const dueJobs = await prisma.notificationJob.findMany({
            where: {
              status: NotificationJobStatus.PENDING,
              channel: NotificationChannel.EMAIL,
              nextAttemptAt: { lte: new Date() },
            },
            orderBy: { nextAttemptAt: 'asc' },
            take: limit,
            select: { id: true },
          });

          for (const job of dueJobs) {
            const res = await this.processJob(job.id);
            if (res) {
              processedCount++;
            }
          }
        } while (this.rerunRequested);
      } catch (err) {
        console.error('[NotificationDeliveryService] Error processing due jobs:', sanitizeErrorMessage(err));
      } finally {
        this.activeRun = null;
      }

      return processedCount;
    })();

    return this.activeRun;
  }

  /**
   * Recovers any jobs left in PROCESSING state (e.g., due to a server restart/crash)
   * back to PENDING so they are processed cleanly.
   */
  async recoverInterruptedJobs(): Promise<number> {
    const result = await prisma.notificationJob.updateMany({
      where: {
        status: NotificationJobStatus.PROCESSING,
      },
      data: {
        status: NotificationJobStatus.PENDING,
        nextAttemptAt: new Date(),
      },
    });
    return result.count;
  }

  /**
   * Starts the background delivery worker (called on server startup).
   */
  start(pollIntervalMs = 10000): void {
    if (this.pollTimer) {
      return;
    }

    void this.recoverInterruptedJobs()
      .then(() => this.processDueJobs())
      .catch((err) => {
        console.error('[NotificationDeliveryService] Startup recovery failed:', sanitizeErrorMessage(err));
      });

    this.pollTimer = setInterval(() => {
      void this.processDueJobs();
    }, pollIntervalMs);
    this.pollTimer.unref();
  }

  /**
   * Stops the background delivery worker gracefully.
   */
  stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  /**
   * Lists notification delivery jobs for authorized staff with masked PII.
   */
  async getJobsForStaff(query: Partial<GetNotificationJobsQueryInput> = {}): Promise<NotificationJobDTO[]> {
    if (query.channel && query.channel !== NotificationChannel.EMAIL) return [];
    const rows = await prisma.notificationJob.findMany({
      where: {
        ...(query.status ? { status: query.status } : {}),
        channel: NotificationChannel.EMAIL,
      },
      orderBy: { createdAt: 'desc' },
      take: query.limit ?? 50,
      include: {
        ticket: {
          select: {
            ticketNumber: true,
            service: { select: { name: true } },
          },
        },
      },
    });

    return rows.map((row) => this.toDTO(row));
  }

  /**
   * Allows authorized staff to retry a FAILED notification job.
   */
  async retryJobById(jobId: string): Promise<NotificationJobDTO> {
    const existing = await prisma.notificationJob.findUnique({
      where: { id: jobId },
      include: {
        ticket: {
          select: {
            ticketNumber: true,
            service: { select: { name: true } },
          },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError(`Notification job '${jobId}' not found`);
    }

    if (existing.channel !== NotificationChannel.EMAIL) {
      throw new ConflictError('Only email delivery is enabled');
    }

    if (existing.status !== NotificationJobStatus.FAILED) {
      throw new ConflictError('Only failed notification jobs can be retried');
    }

    if (!existing.recipient) {
      throw new ConflictError('Cannot retry notification job without a valid recipient');
    }

    const reset = await prisma.notificationJob.updateMany({
      where: { id: jobId, status: NotificationJobStatus.FAILED },
      data: {
        status: NotificationJobStatus.PENDING,
        attempts: 0,
        nextAttemptAt: new Date(),
        lastError: null,
      },
    });
    if (reset.count !== 1) {
      throw new ConflictError('Notification job is already being retried');
    }

    const processed = await this.processJob(jobId);
    if (processed) {
      return processed;
    }

    const refreshed = await prisma.notificationJob.findUniqueOrThrow({
      where: { id: jobId },
      include: {
        ticket: {
          select: {
            ticketNumber: true,
            service: { select: { name: true } },
          },
        },
      },
    });
    return this.toDTO(refreshed);
  }

  private toDTO(row: {
    id: string;
    ticketId: string | null;
    userId: string | null;
    eventType: string;
    channel: string;
    recipient: string | null;
    status: string;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: Date;
    providerName: string | null;
    providerMessageId: string | null;
    lastError: string | null;
    sentAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    ticket?: {
      ticketNumber: string;
      service?: { name: string } | null;
    } | null;
  }): NotificationJobDTO {
    const channel = row.channel as NotificationChannel;
    return {
      id: row.id,
      ticketId: row.ticketId,
      ticketNumber: row.ticket?.ticketNumber ?? null,
      serviceName: row.ticket?.service?.name ?? null,
      userId: row.userId,
      eventType: row.eventType as NotificationEventType,
      channel,
      maskedRecipient: maskRecipient(channel, row.recipient),
      status: row.status as NotificationJobStatus,
      attempts: row.attempts,
      maxAttempts: row.maxAttempts,
      nextAttemptAt: row.nextAttemptAt,
      providerName: row.providerName,
      providerMessageId: row.providerMessageId,
      lastError: row.lastError,
      sentAt: row.sentAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}

export const notificationDeliveryService = new NotificationDeliveryService();
