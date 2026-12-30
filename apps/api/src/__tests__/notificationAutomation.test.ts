import { describe, it, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express, { Request, Response } from 'express';
import request from 'supertest';
import {
  NotificationChannel,
  NotificationEventType,
  NotificationJobStatus,
  UserRole,
} from '@gatimaan/shared';
import { prisma } from '../db/client.js';
import { ticketsRouter } from '../routes/tickets.js';
import { notificationsRouter } from '../routes/notifications.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { initNotificationSubscribers } from '../events/notificationSubscriber.js';
import { notificationDeliveryService } from '../services/notificationDeliveryService.js';
import { setSmsProviderForTest } from '../services/sms/index.js';
import { setEmailProviderForTest, EmailMessage } from '../services/email/index.js';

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

  it('sends one email at registration, turn and completion and never sends SMS', async () => {
    const emails: EmailMessage[] = [];
    let smsCount = 0;
    setSmsProviderForTest({ name: 'TEST_SMS', async sendSms() { smsCount++; return { success: true }; } });
    setEmailProviderForTest({ name: 'TEST_EMAIL', async sendEmail(msg) { emails.push(msg); return { success: true, messageId: `email-${emails.length}` }; } });
    const citizen = buildAuthApp(citizenClerkId, citizenEmail, UserRole.CUSTOMER);
    const operator = buildAuthApp(operatorClerkId, operatorEmail, UserRole.OPERATOR);
    const issue = await request(citizen).post('/api/tickets/issue').send({ serviceId });
    assert.equal(issue.status, 201);
    const ticketId = issue.body.id as string;
    const number = issue.body.ticketNumber as string;
    createdTicketIds.push(ticketId);
    await waitForCondition(async () => (await prisma.notificationJob.count({ where: { ticketId, eventType: NotificationEventType.TICKET_ISSUED, channel: NotificationChannel.EMAIL, status: NotificationJobStatus.SENT } })) === 1);
    assert.ok(emails[0].text.includes(number));
    const called = await request(operator).post('/api/tickets/call-next').send({ counterId, serviceId });
    assert.equal(called.body.ticket.id, ticketId);
    await waitForCondition(async () => (await prisma.notificationJob.count({ where: { ticketId, eventType: NotificationEventType.TICKET_CALLED, channel: NotificationChannel.EMAIL, status: NotificationJobStatus.SENT } })) === 1);
    assert.ok(emails[1].text.includes(`Counter ${counterNumber}`));
    await request(operator).post(`/api/tickets/${ticketId}/serve`).send({ counterId }).expect(200);
    await request(operator).post(`/api/tickets/${ticketId}/complete`).send({ counterId }).expect(200);
    await waitForCondition(async () => (await prisma.notificationJob.count({ where: { ticketId, eventType: NotificationEventType.TICKET_COMPLETED, channel: NotificationChannel.EMAIL, status: NotificationJobStatus.SENT } })) === 1);
    assert.match(emails[2].text, /completed/i);
    assert.equal(emails.length, 3);
    assert.equal(smsCount, 0);
    const jobs = await prisma.notificationJob.findMany({ where: { ticketId } });
    assert.equal(jobs.length, 3);
    assert.ok(jobs.every((job) => job.channel === NotificationChannel.EMAIL));
  });

  it('records a missing email as failed and never reports it sent', async () => {
    const app = buildAuthApp(noContactClerkId, noContactEmail, UserRole.CUSTOMER);
    const res = await request(app).post('/api/tickets/issue').send({ serviceId });
    assert.equal(res.status, 201);
    createdTicketIds.push(res.body.id);
    const jobs = await prisma.notificationJob.findMany({ where: { ticketId: res.body.id } });
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].status, NotificationJobStatus.FAILED);
    assert.equal(jobs[0].sentAt, null);
  });

  it('retries failed email delivery and recovers interrupted email jobs', async () => {
    let attempts = 0;
    setEmailProviderForTest({ name: 'FLAKY_EMAIL', async sendEmail() {
      attempts++;
      return attempts === 1 ? { success: false, error: 'temporary', isTransientError: true } : { success: true, messageId: 'ok' };
    } });
    const job = await notificationDeliveryService.enqueueJob({ userId: citizenDbId, eventType: NotificationEventType.TICKET_CALLED,
      channel: NotificationChannel.EMAIL, recipient: citizenEmail, message: 'Test', idempotencyKey: `retry-email-${runId}` });
    try {
      await notificationDeliveryService.processJob(job.id);
      await new Promise((resolve) => setTimeout(resolve, 100));
      await notificationDeliveryService.processJob(job.id);
      assert.equal((await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } })).status, NotificationJobStatus.SENT);
      await prisma.notificationJob.update({ where: { id: job.id }, data: { status: NotificationJobStatus.PROCESSING } });
      assert.ok(await notificationDeliveryService.recoverInterruptedJobs() >= 1);
      await notificationDeliveryService.processJob(job.id);
      assert.equal((await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } })).status, NotificationJobStatus.SENT);
    } finally {
      await prisma.notificationJob.delete({ where: { id: job.id } });
    }
  });

  it('blocks delivery and staff retry of previously queued SMS jobs', async () => {
    const job = await notificationDeliveryService.enqueueJob({ userId: citizenDbId, eventType: NotificationEventType.TICKET_CALLED,
      channel: NotificationChannel.SMS, recipient: citizenPhone, message: 'Do not send', idempotencyKey: `disabled-sms-${runId}` });
    try {
      assert.equal(await notificationDeliveryService.processJob(job.id), null);
      const operator = buildAuthApp(operatorClerkId, operatorEmail, UserRole.OPERATOR);
      await request(operator).post(`/api/admin/notifications/jobs/${job.id}/retry`).expect(409);
    } finally {
      await prisma.notificationJob.delete({ where: { id: job.id } });
    }
  });
});
