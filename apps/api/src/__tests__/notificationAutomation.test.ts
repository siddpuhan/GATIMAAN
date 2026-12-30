import { describe, it, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express, { Request, Response } from 'express';
import request from 'supertest';
import {
  NotificationChannel,
  NotificationEventType,
  NotificationJobStatus,
  TicketStatus,
  UserRole,
} from '@gatimaan/shared';
import { prisma } from '../db/client.js';
import { createApp } from '../app.js';
import { ticketsRouter } from '../routes/tickets.js';
import { notificationsRouter } from '../routes/notifications.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { initNotificationSubscribers } from '../events/notificationSubscriber.js';
import { notificationService } from '../services/notificationService.js';
import { notificationDeliveryService } from '../services/notificationDeliveryService.js';
import { setSmsProviderForTest, SmsMessage, SmsProvider, SmsResult } from '../services/sms/index.js';
import { setEmailProviderForTest, EmailMessage, EmailProvider, EmailResult } from '../services/email/index.js';

describe('Phase 2 Notification Automation Integration Tests', () => {
  const runId = `${process.pid}_${Date.now()}_${Math.floor(Math.random() * 9000) + 1000}`;
  const serviceCode = `NA${Math.floor(Math.random() * 9000) + 1000}`;
  const counterNumber = 85000 + (Math.floor(Math.random() * 4000) % 4000);

  const citizenClerkId = `test_cust_na_${runId}`;
  const citizenEmail = `citizen_na_${runId}@example.com`;
  const citizenPhone = `+9198765${String(Math.floor(Math.random() * 90000) + 10000)}`;

  const noContactClerkId = `test_nocontact_na_${runId}`;
  const noContactEmail = `${noContactClerkId}@clerk.user`;

  const operatorClerkId = `test_op_na_${runId}`;
  const operatorEmail = `op_na_${runId}@example.com`;

  let serviceId: string;
  let counterId: string;
  let citizenDbId: string;
  let noContactDbId: string;
  let operatorDbId: string;
  const createdTicketIds: string[] = [];

  function buildAuthApp(clerkUserId: string, email: string, role: UserRole) {
    const app = express();
    app.use(express.json());
    app.use((req: Request, _res: Response, next) => {
      req.auth = () => ({
        userId: clerkUserId,
        sessionClaims: {
          email,
          name: `Test ${role}`,
          metadata: { role },
        },
      });
      next();
    });
    app.use('/', ticketsRouter);
    app.use('/', notificationsRouter);
    app.use(errorHandler);
    return app;
  }

  async function waitForCondition(fn: () => Promise<boolean>, timeoutMs = 15000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await fn()) return;
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error(`Condition not met within ${timeoutMs}ms`);
  }

  before(async () => {
    initNotificationSubscribers();
    notificationDeliveryService.setBaseRetryDelayMsForTest(20);

    const service = await prisma.service.create({
      data: {
        code: serviceCode,
        name: `Revenue & Land Records ${runId}`,
        prefix: 'RL',
        avgDurationMinutes: 10,
        priority: 1,
        isActive: true,
      },
    });
    serviceId = service.id;

    const counter = await prisma.counter.create({
      data: {
        counterNumber,
        name: `Counter ${counterNumber}`,
        isActive: true,
      },
    });
    counterId = counter.id;

    const opUser = await prisma.user.create({
      data: {
        clerkUserId: operatorClerkId,
        email: operatorEmail,
        name: 'Operator Test',
        role: UserRole.OPERATOR,
      },
    });
    operatorDbId = opUser.id;

    await prisma.counterSession.create({
      data: {
        counterId,
        userId: operatorDbId,
        isActive: true,
      },
    });

    const citizen = await prisma.user.create({
      data: {
        clerkUserId: citizenClerkId,
        email: citizenEmail,
        phone: citizenPhone,
        name: 'Citizen Test',
        role: UserRole.CUSTOMER,
      },
    });
    citizenDbId = citizen.id;

    const noContact = await prisma.user.create({
      data: {
        clerkUserId: noContactClerkId,
        email: noContactEmail,
        phone: null,
        name: 'No Contact Citizen',
        role: UserRole.CUSTOMER,
      },
    });
    noContactDbId = noContact.id;
  });

  afterEach(() => {
    setSmsProviderForTest(null);
    setEmailProviderForTest(null);
  });

  after(async () => {
    notificationDeliveryService.stop();
    notificationDeliveryService.setBaseRetryDelayMsForTest(2000);
    setSmsProviderForTest(null);
    setEmailProviderForTest(null);

    if (createdTicketIds.length > 0) {
      await prisma.notificationJob.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
      await prisma.notification.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
      await prisma.ticket.deleteMany({ where: { id: { in: createdTicketIds } } });
    }
    await prisma.counterSession.deleteMany({ where: { counterId } });
    await prisma.counter.delete({ where: { id: counterId } }).catch(() => {});
    await prisma.service.delete({ where: { id: serviceId } }).catch(() => {});
    await prisma.user.deleteMany({
      where: { id: { in: [citizenDbId, noContactDbId, operatorDbId].filter(Boolean) } },
    });
  });

  it('sends SMS and Email on ticket creation (with ticket number, service, tracking link), SMS-only on turn, and SMS+Email on completion while keeping in-app alerts', async () => {
    const sentSms: SmsMessage[] = [];
    const sentEmails: EmailMessage[] = [];

    const smsDouble: SmsProvider = {
      name: 'TEST_SMS',
      async sendSms(msg): Promise<SmsResult> {
        sentSms.push(msg);
        return { success: true, messageId: `sms-${sentSms.length}` };
      },
    };
    const emailDouble: EmailProvider = {
      name: 'TEST_EMAIL',
      async sendEmail(msg): Promise<EmailResult> {
        sentEmails.push(msg);
        return { success: true, messageId: `email-${sentEmails.length}` };
      },
    };
    setSmsProviderForTest(smsDouble);
    setEmailProviderForTest(emailDouble);

    const citizenApp = buildAuthApp(citizenClerkId, citizenEmail, UserRole.CUSTOMER);
    const operatorApp = buildAuthApp(operatorClerkId, operatorEmail, UserRole.OPERATOR);

    // 1. Issue ticket
    const issueRes = await request(citizenApp)
      .post('/api/tickets/issue')
      .send({ serviceId });
    assert.equal(issueRes.status, 201);
    const ticketId = issueRes.body.id as string;
    const ticketNumber = issueRes.body.ticketNumber as string;
    createdTicketIds.push(ticketId);

    await waitForCondition(async () => {
      const jobs = await prisma.notificationJob.findMany({
        where: { ticketId, eventType: NotificationEventType.TICKET_ISSUED },
      });
      return jobs.length === 2 && jobs.every((j) => j.status === NotificationJobStatus.SENT);
    });

    assert.equal(sentSms.length, 1);
    assert.match(sentSms[0].message, new RegExp(ticketNumber));
    assert.match(sentSms[0].message, /Revenue & Land Records/);
    assert.match(sentSms[0].message, new RegExp(`/ticket/${ticketId}`));

    assert.equal(sentEmails.length, 1);
    assert.match(sentEmails[0].text, new RegExp(ticketNumber));
    assert.match(sentEmails[0].text, /Revenue & Land Records/);
    assert.match(sentEmails[0].text, new RegExp(`/ticket/${ticketId}`));

    // 2. Call ticket (turn comes): SMS only, NO turn email, and in-app WEB_PUSH alert created
    const callRes = await request(operatorApp)
      .post('/api/tickets/call-next')
      .send({ counterId, serviceId });
    assert.equal(callRes.status, 200);
    assert.equal(callRes.body.ticket.id, ticketId);

    await waitForCondition(async () => {
      const jobs = await prisma.notificationJob.findMany({
        where: { ticketId, eventType: NotificationEventType.TICKET_CALLED },
      });
      return jobs.length === 1 && jobs[0].status === NotificationJobStatus.SENT;
    });

    const calledJobs = await prisma.notificationJob.findMany({
      where: { ticketId, eventType: NotificationEventType.TICKET_CALLED },
    });
    assert.equal(calledJobs.length, 1);
    assert.equal(calledJobs[0].channel, NotificationChannel.SMS);
    assert.equal(sentSms.length, 2);
    assert.match(sentSms[1].message, new RegExp(ticketNumber));
    assert.match(sentSms[1].message, new RegExp(`Counter ${counterNumber}`));
    // Still only 1 email (no turn email)
    assert.equal(sentEmails.length, 1);

    // 3. Serve and complete ticket: SMS + Email completion confirmation + in-app WEB_PUSH
    const serveRes = await request(operatorApp)
      .post(`/api/tickets/${ticketId}/serve`)
      .send({ counterId });
    assert.equal(serveRes.status, 200);

    const completeRes = await request(operatorApp)
      .post(`/api/tickets/${ticketId}/complete`)
      .send({ counterId });
    assert.equal(completeRes.status, 200);

    await waitForCondition(async () => {
      const jobs = await prisma.notificationJob.findMany({
        where: { ticketId, eventType: NotificationEventType.TICKET_COMPLETED },
      });
      return jobs.length === 2 && jobs.every((j) => j.status === NotificationJobStatus.SENT);
    });

    assert.equal(sentSms.length, 3);
    assert.equal(sentEmails.length, 2);
    assert.match(sentSms[2].message, /completed/i);
    assert.match(sentEmails[1].text, /Thank you for using GATIMAAN/i);

    // Verify in-app WEB_PUSH notifications still work
    const inAppNotifs = await prisma.notification.findMany({
      where: { ticketId },
      orderBy: { createdAt: 'asc' },
    });
    assert.equal(inAppNotifs.length, 2); // CALLED + COMPLETED
    assert.ok(inAppNotifs.every((n) => n.channel === NotificationChannel.WEB_PUSH));
  });

  it('records FAILED when citizen contact details are missing instead of claiming SENT', async () => {
    const noContactApp = buildAuthApp(noContactClerkId, noContactEmail, UserRole.CUSTOMER);
    const res = await request(noContactApp)
      .post('/api/tickets/issue')
      .send({ serviceId });
    assert.equal(res.status, 201);
    const ticketId = res.body.id as string;
    createdTicketIds.push(ticketId);

    await waitForCondition(async () => {
      const jobs = await prisma.notificationJob.findMany({ where: { ticketId } });
      return jobs.length === 2;
    });

    const jobs = await prisma.notificationJob.findMany({ where: { ticketId } });
    assert.equal(jobs.length, 2);
    for (const job of jobs) {
      assert.equal(job.status, NotificationJobStatus.FAILED);
      assert.equal(job.sentAt, null);
      assert.ok(job.lastError && job.lastError.includes('Missing'));
    }
  });

  it('retries transient failures up to limit, avoids duplicate jobs on repeated events, and recovers interrupted jobs on restart', async () => {
    let smsAttempts = 0;
    const smsFlaky: SmsProvider = {
      name: 'FLAKY_SMS',
      async sendSms(msg): Promise<SmsResult> {
        smsAttempts++;
        assert.ok(msg.idempotencyKey, 'Provider should receive idempotencyKey');
        if (smsAttempts === 1) {
          return { success: false, error: 'Temporary gateway timeout', isTransientError: true };
        }
        return { success: true, messageId: `flaky-ok-${smsAttempts}` };
      },
    };
    const emailAlwaysFails: EmailProvider = {
      name: 'FAIL_EMAIL',
      async sendEmail(): Promise<EmailResult> {
        return { success: false, error: 'Permanent bounce', isTransientError: false };
      },
    };
    setSmsProviderForTest(smsFlaky);
    setEmailProviderForTest(emailAlwaysFails);

    // Create a ticket directly and trigger handleTicketIssued twice (duplicate event)
    const ticket = await prisma.ticket.create({
      data: {
        ticketNumber: `RL-DUP-${Math.floor(Math.random() * 1000)}`,
        serviceId,
        userId: citizenDbId,
        status: TicketStatus.WAITING,
      },
      include: { service: true, counter: true },
    });
    createdTicketIds.push(ticket.id);

    await notificationService.handleTicketIssued(ticket as unknown as Parameters<typeof notificationService.handleTicketIssued>[0]);
    await notificationService.handleTicketIssued(ticket as unknown as Parameters<typeof notificationService.handleTicketIssued>[0]);

    // Wait for initial processing (SMS attempt 1 -> PENDING retry; Email -> FAILED immediately)
    await waitForCondition(async () => {
      const jobs = await prisma.notificationJob.findMany({ where: { ticketId: ticket.id } });
      return jobs.length === 2 && jobs.some((j) => j.channel === NotificationChannel.EMAIL && j.status === NotificationJobStatus.FAILED);
    });

    // Only 2 jobs total (duplicate event did not create duplicate jobs)
    const jobsAfterDup = await prisma.notificationJob.findMany({ where: { ticketId: ticket.id } });
    assert.equal(jobsAfterDup.length, 2);

    // Retry SMS now that baseRetryDelayMs is 20ms
    await new Promise((r) => setTimeout(r, 60));
    await notificationDeliveryService.processDueJobs();

    await waitForCondition(async () => {
      const j = await prisma.notificationJob.findFirst({
        where: { ticketId: ticket.id, channel: NotificationChannel.SMS },
      });
      return j?.status === NotificationJobStatus.SENT;
    });

    const smsJob = await prisma.notificationJob.findFirstOrThrow({
      where: { ticketId: ticket.id, channel: NotificationChannel.SMS },
    });
    assert.equal(smsJob.status, NotificationJobStatus.SENT);
    assert.equal(smsJob.attempts, 2);

    // Simulate server crash mid-processing on a new job, then restart recovery
    const interruptedJob = await notificationDeliveryService.enqueueJob({
      ticketId: ticket.id,
      userId: citizenDbId,
      eventType: NotificationEventType.TICKET_CALLED,
      channel: NotificationChannel.SMS,
      recipient: citizenPhone,
      message: 'Interrupted turn alert',
      idempotencyKey: `ticket:${ticket.id}:TICKET_CALLED:SMS`,
    });
    await prisma.notificationJob.update({
      where: { id: interruptedJob.id },
      data: { status: NotificationJobStatus.PROCESSING },
    });

    const recoveredCount = await notificationDeliveryService.recoverInterruptedJobs();
    assert.ok(recoveredCount >= 1);
    await notificationDeliveryService.processDueJobs();

    const recovered = await prisma.notificationJob.findUniqueOrThrow({ where: { id: interruptedJob.id } });
    assert.equal(recovered.status, NotificationJobStatus.SENT);
  });

  it('keeps ticket issuance fast even when provider is slow or failing, and restricts failed-job visibility to authorized staff with masked PII', async () => {
    let releaseDelivery!: () => void;
    const deliveryBlocked = new Promise<void>((resolve) => { releaseDelivery = resolve; });
    setSmsProviderForTest({
      name: 'SLOW_SMS',
      async sendSms(): Promise<SmsResult> {
        await deliveryBlocked;
        return { success: false, error: 'Simulated outage', isTransientError: false };
      },
    });
    setEmailProviderForTest({
      name: 'SLOW_EMAIL',
      async sendEmail(): Promise<EmailResult> {
        await deliveryBlocked;
        return { success: false, error: 'Simulated outage', isTransientError: false };
      },
    });

    const citizenApp = buildAuthApp(citizenClerkId, citizenEmail, UserRole.CUSTOMER);
    const operatorApp = buildAuthApp(operatorClerkId, operatorEmail, UserRole.OPERATOR);
    const unauthApp = createApp();

    let issueRes;
    try {
      issueRes = await Promise.race([
        request(citizenApp).post('/api/tickets/issue')
          .send({ serviceId, contactPhone: '+919988776655', contactEmail: 'override@example.com' }),
        new Promise<never>((_, reject) => {
          const timer = setTimeout(() => reject(new Error('Ticket issuance blocked on delivery')), 30000);
          timer.unref();
        }),
      ]);
    } finally {
      releaseDelivery();
    }

    assert.equal(issueRes.status, 201);
    const ticketId = issueRes.body.id as string;
    createdTicketIds.push(ticketId);

    await waitForCondition(async () => {
      const jobs = await prisma.notificationJob.findMany({ where: { ticketId } });
      return jobs.length === 2 && jobs.every((j) => j.status === NotificationJobStatus.FAILED);
    }, 20000);

    // Unauthenticated and CUSTOMER requests must be denied
    const unauthRes = await request(unauthApp).get('/api/admin/notifications/jobs?status=FAILED');
    assert.equal(unauthRes.status, 401);

    const custRes = await request(citizenApp).get('/api/admin/notifications/jobs?status=FAILED');
    assert.equal(custRes.status, 403);

    // Staff can inspect failed deliveries with masked PII
    const staffRes = await request(operatorApp).get('/api/admin/notifications/jobs?status=FAILED');
    assert.equal(staffRes.status, 200);
    const matching = (staffRes.body as Array<{ id: string; ticketId: string; maskedRecipient: string | null }>).filter(
      (j) => j.ticketId === ticketId
    );
    assert.equal(matching.length, 2);
    for (const job of matching) {
      assert.ok(job.maskedRecipient);
      assert.ok(!job.maskedRecipient!.includes('9988776655'));
      assert.ok(!job.maskedRecipient!.includes('override@example.com'));
    }

    // Staff can retry once provider recovers
    setSmsProviderForTest({
      name: 'RECOVERED_SMS',
      async sendSms(): Promise<SmsResult> {
        return { success: true, messageId: 'recovered-1' };
      },
    });
    const smsFailed = matching.find((j) => j.maskedRecipient?.endsWith('6655'));
    assert.ok(smsFailed);
    const retryRes = await request(operatorApp).post(`/api/admin/notifications/jobs/${smsFailed!.id}/retry`);
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.body.status, NotificationJobStatus.SENT);
  });
});
