import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express, { Request, Response } from 'express';
import request from 'supertest';
import { FootfallEventType, UserRole } from '@gatimaan/shared';
import { createApp } from '../app.js';
import { prisma } from '../db/client.js';
import { requireAuth, requireRole, syncUserMiddleware } from '../middleware/auth.js';
import { footfallService } from '../services/footfallService.js';

describe('Footfall Ingestion & Telemetry Integration Tests', () => {
  const app = createApp();
  const testRunId = `${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const testDeviceId = `GATE-TEST-${testRunId}`;
  let deviceDbId: string;
  let snapshotId: string | undefined;

  before(async () => {

    // Create test gate device
    const dev = await prisma.device.create({
      data: {
        deviceId: testDeviceId,
        keyHash: testDeviceId,
        name: 'Test Entry Gate',
        deviceType: 'GATE',
        location: 'North Entry',
        isActive: true,
      },
    });
    deviceDbId = dev.id;
    await prisma.footfallEvent.create({ data: { deviceId: deviceDbId, clientEventId: testRunId, eventType: FootfallEventType.IN } });
  });

  after(async () => {

    // Clean up test events, snapshots, and devices
    await prisma.footfallEvent.deleteMany({
      where: { deviceId: deviceDbId },
    });
    if (snapshotId) await prisma.footfallSnapshot.deleteMany({ where: { id: snapshotId } });
        await prisma.device.deleteMany({
      where: { id: deviceDbId },
    });
  });

  it('should generate hourly snapshot and retrieve summary telemetry', async () => {
    // Test service layer directly for snapshot generation
    const snapshotDate = new Date(Date.UTC(2200, 0, 1) + Math.floor(Math.random() * 1_000_000) * 3_600_000);
    assert.equal(await prisma.footfallSnapshot.findFirst({ where: { timestamp: snapshotDate } }), null);
    const snapshot = await footfallService.generateSnapshot(snapshotDate);
    snapshotId = snapshot.id;
    assert.ok(snapshot.id);
    assert.ok(typeof snapshot.countIn === 'number');
    assert.ok(typeof snapshot.countOut === 'number');
    assert.ok(snapshot.netOccupancy >= 0);

    // Test summary calculation
    const summary = await footfallService.getFootfallSummary();
    assert.ok(typeof summary.currentOccupancy === 'number');
    assert.ok(summary.todayCountIn >= 1);
    assert.ok(summary.peakOccupancyToday >= 0);
  });

  it('should protect GET /api/footfall/current with admin authorization', async () => {
    // Unauthenticated request should fail
    const unauthRes = await request(app).get('/api/footfall/current');
    assert.equal(unauthRes.status, 401);

    // Admin authenticated request
    const adminApp = express();
    adminApp.use((req: Request, _res: Response, next) => {
      req.auth = () => ({
        userId: 'admin_test_123',
        sessionClaims: { metadata: { role: 'ADMIN' } },
      });
      next();
    });
    adminApp.get(
      '/api/footfall/current',
      requireAuth,
      requireRole(UserRole.ADMIN),
      syncUserMiddleware,
      async (_req, res, next) => {
        try {
          const summary = await footfallService.getFootfallSummary();
          res.status(200).json(summary);
        } catch (err) {
          next(err);
        }
      }
    );

    const authRes = await request(adminApp).get('/api/footfall/current');
    assert.equal(authRes.status, 200);
    assert.ok(typeof authRes.body.currentOccupancy === 'number');
    assert.ok(typeof authRes.body.todayCountIn === 'number');
  });

  it('should list recent footfall events via GET /api/footfall/events with admin authorization', async () => {
    const adminApp = express();
    adminApp.use((req: Request, _res: Response, next) => {
      req.auth = () => ({
        userId: 'admin_test_123',
        sessionClaims: { metadata: { role: 'ADMIN' } },
      });
      next();
    });
    adminApp.get(
      '/api/footfall/events',
      requireAuth,
      requireRole(UserRole.ADMIN),
      syncUserMiddleware,
      async (req, res, next) => {
        try {
          const limit = req.query.limit ? Math.min(100, Math.max(1, Number(req.query.limit))) : 25;
          const events = await footfallService.listRecentEvents(limit);
          res.status(200).json(events);
        } catch (err) {
          next(err);
        }
      }
    );

    const res = await request(adminApp).get('/api/footfall/events?limit=10');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body));
    assert.ok(res.body.length > 0);
    assert.ok(res.body[0].deviceId);
    assert.ok(res.body[0].eventType);
  });

});
