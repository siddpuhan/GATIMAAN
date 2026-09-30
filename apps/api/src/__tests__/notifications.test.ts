import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import express, { Request, Response } from 'express';
import request from 'supertest';
import { createApp } from '../app.js';
import { notificationsRouter } from '../routes/notifications.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { prisma, disconnectDb } from '../db/client.js';
import { notificationService } from '../services/notificationService.js';
import { queueService } from '../services/queueService.js';
import { NotificationChannel } from '@gatimaan/shared';

function createAuthApp(userId: string, email: string) {
  const app = express();
  app.use(express.json());
  app.use((req: Request, _res: Response, next) => {
    req.auth = () => ({
      userId,
      sessionClaims: {
        email,
        metadata: { role: 'CUSTOMER' },
      },
    });
    next();
  });
  app.use('/', notificationsRouter);
  app.use(errorHandler);
  return app;
}

describe('Notifications API & Service Integration Tests (Phase 13)', () => {
  const testRunId = `${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const testUserAId = `test_clerk_notif_a_${testRunId}`;
  const testUserBId = `test_clerk_notif_b_${testRunId}`;
  const testUserAEmail = `notif_a_${testRunId}@test.local`;
  const testUserBEmail = `notif_b_${testRunId}@test.local`;
  let dbUserAId: string;
  let dbUserBId: string;
  let testServiceId: string;
  let createdNotifId: string;

  after(async () => {
    // Cleanup created test records
    await prisma.notification.deleteMany({
      where: {
        userId: { in: [dbUserAId, dbUserBId].filter(Boolean) },
      },
    });
    await prisma.ticket.deleteMany({
      where: { serviceId: testServiceId },
    });
    if (testServiceId) {
      await prisma.service.delete({ where: { id: testServiceId } }).catch(() => {});
    }
    await prisma.user.deleteMany({
      where: { clerkUserId: { in: [testUserAId, testUserBId] } },
    });
  });

  it('should reject unauthenticated request to GET /api/notifications with 401', async () => {
    const unauthApp = createApp();
    const res = await request(unauthApp).get('/api/notifications');
    assert.strictEqual(res.status, 401);
  });

  it('should synchronize user and return empty list when user has no notifications', async () => {
    const appA = createAuthApp(testUserAId, testUserAEmail);
    const res = await request(appA).get('/api/notifications');
    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(res.body));
    assert.strictEqual(res.body.length, 0);

    const user = await prisma.user.findUnique({ where: { clerkUserId: testUserAId } });
    assert.ok(user);
    dbUserAId = user!.id;
  });

  it('should create and retrieve notifications for user A and never expose them to user B', async () => {
    // Synchronize User B
    const appB = createAuthApp(testUserBId, testUserBEmail);
    const resBInitial = await request(appB).get('/api/notifications');
    assert.strictEqual(resBInitial.status, 200);
    const userB = await prisma.user.findUnique({ where: { clerkUserId: testUserBId } });
    assert.ok(userB);
    dbUserBId = userB!.id;

    // Create a notification for User A
    const created = await notificationService.createNotification({
      userId: dbUserAId,
      message: 'Test notification for User A',
      channel: NotificationChannel.WEB_PUSH,
    });
    assert.ok(created.id);
    assert.strictEqual(created.read, false);
    createdNotifId = created.id;

    // User A fetches notifications
    const appA = createAuthApp(testUserAId, testUserAEmail);
    const resA = await request(appA).get('/api/notifications');
    assert.strictEqual(resA.status, 200);
    assert.strictEqual(resA.body.length, 1);
    assert.strictEqual(resA.body[0].id, createdNotifId);
    assert.strictEqual(resA.body[0].message, 'Test notification for User A');

    // User B fetches notifications (must be 0)
    const resB = await request(appB).get('/api/notifications');
    assert.strictEqual(resB.status, 200);
    assert.strictEqual(resB.body.length, 0);
  });

  it('should mark a specific notification as read via PATCH /api/notifications/:id/read', async () => {
    const appA = createAuthApp(testUserAId, testUserAEmail);
    const res = await request(appA).patch(`/api/notifications/${createdNotifId}/read`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.id, createdNotifId);
    assert.strictEqual(res.body.read, true);

    const updated = await prisma.notification.findUnique({ where: { id: createdNotifId } });
    assert.strictEqual(updated?.read, true);
  });

  it('should mark all unread notifications as read via POST /api/notifications/read-all', async () => {
    // Create 2 unread notifications for User A
    await notificationService.createNotification({
      userId: dbUserAId,
      message: 'Second notification for User A',
    });
    await notificationService.createNotification({
      userId: dbUserAId,
      message: 'Third notification for User A',
    });

    const appA = createAuthApp(testUserAId, testUserAEmail);
    const markAllRes = await request(appA).post('/api/notifications/read-all');
    assert.strictEqual(markAllRes.status, 200);
    assert.strictEqual(markAllRes.body.success, true);
    assert.strictEqual(markAllRes.body.count, 2);

    // Verify all are read
    const resA = await request(appA).get('/api/notifications?unreadOnly=true');
    assert.strictEqual(resA.status, 200);
    assert.strictEqual(resA.body.length, 0);
  });

  it('should generate a turn notification when handleTicketCalled is executed', async () => {
    // Create test service
    const service = await prisma.service.create({
      data: {
        code: `NOTIF_${Date.now().toString().slice(-4)}`,
        name: 'Notification Test Service',
        prefix: 'NOT',
        avgDurationMinutes: 10,
        isActive: true,
      },
    });
    testServiceId = service.id;

    // Issue ticket for user A
    const ticket = await queueService.issueTicket({ serviceId: service.id, priority: 1 }, dbUserAId);

    // Simulate ticket called
    await notificationService.handleTicketCalled({
      ...ticket,
      counter: { id: 'test-counter', counterNumber: 4, name: 'Counter 4' },
    });

    const notifs = await notificationService.getUserNotifications(dbUserAId);
    const turnNotif = notifs.find((n) => n.ticketId === ticket.id && n.message.includes('now being served'));
    assert.ok(turnNotif);
    assert.ok(turnNotif!.message.includes('Counter 4'));
  });

  it('should evaluate approaching turns and strictly prevent duplicate notifications', async () => {
    // Clear any prior tickets for clean FIFO queue indexing
    await prisma.ticket.deleteMany({ where: { serviceId: testServiceId } });

    // Issue 3 tickets for service
    await queueService.issueTicket({ serviceId: testServiceId, priority: 1 }, dbUserAId);
    await queueService.issueTicket({ serviceId: testServiceId, priority: 1 }, dbUserAId);
    const t3 = await queueService.issueTicket({ serviceId: testServiceId, priority: 1 }, dbUserAId);

    // t3 is at index 2 (2 people ahead: t1 and t2)
    await notificationService.checkApproachingTurns(testServiceId);

    const notifsFirst = await notificationService.getUserNotifications(dbUserAId);
    const approachingFirst = notifsFirst.filter(
      (n) => n.ticketId === t3.id && n.message.includes('almost up')
    );
    assert.strictEqual(approachingFirst.length, 1);

    // Run approaching turns check again (e.g. queue state recalculation)
    await notificationService.checkApproachingTurns(testServiceId);

    const notifsSecond = await notificationService.getUserNotifications(dbUserAId);
    const approachingSecond = notifsSecond.filter(
      (n) => n.ticketId === t3.id && n.message.includes('almost up')
    );
    // MUST still be exactly 1 (deduplication guarantee)
    assert.strictEqual(approachingSecond.length, 1);
  });
});
