import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import express, { Request, Response } from 'express';
import request from 'supertest';
import { UserRole } from '@gatimaan/shared';
import { createApp } from '../app.js';
import {
  extractRoleFromAuth,
  requireAuth,
  requireRole,
  syncUserRecord,
} from '../middleware/auth.js';
import { prisma, disconnectDb } from '../db/client.js';

describe('Auth & RBAC Middleware Unit Tests', () => {
  it('should extract UserRole.ADMIN when publicMetadata role is ADMIN', () => {
    const authWithMetadata = {
      userId: 'user_admin_123',
      sessionClaims: {
        metadata: { role: 'ADMIN' },
      },
    };

    assert.equal(
      extractRoleFromAuth(authWithMetadata as unknown as Request['auth']),
      UserRole.ADMIN
    );
  });

  it('should extract UserRole.OPERATOR when publicMetadata role is OPERATOR', () => {
    const authWithMetadata = {
      userId: 'user_operator_123',
      sessionClaims: {
        publicMetadata: { role: 'OPERATOR' },
      },
    };

    assert.equal(
      extractRoleFromAuth(authWithMetadata as unknown as Request['auth']),
      UserRole.OPERATOR
    );
  });

  it('should fallback safely to UserRole.CUSTOMER when metadata is missing or not elevated', () => {
    const authNoMetadata = {
      userId: 'user_cust_123',
      sessionClaims: {},
    };

    assert.equal(
      extractRoleFromAuth(authNoMetadata as unknown as Request['auth']),
      UserRole.CUSTOMER
    );

    const authInvalidRole = {
      userId: 'user_cust_456',
      sessionClaims: { metadata: { role: 'SUPERUSER' } },
    };

    assert.equal(
      extractRoleFromAuth(authInvalidRole as unknown as Request['auth']),
      UserRole.CUSTOMER
    );
  });

  it('should block unauthenticated requests with 401 Unauthorized', async () => {
    const app = createApp();

    const response = await request(app).get('/api/auth/me');

    assert.equal(response.status, 401);
    assert.equal(response.body.error, 'Unauthorized');
  });

  it('should block CUSTOMER users from admin routes with 403 Forbidden', async () => {
    const testApp = express();
    testApp.use((req: Request, _res: Response, next) => {
      req.auth = () => ({
        userId: 'user_customer_test',
        sessionClaims: { metadata: { role: 'CUSTOMER' } },
      });
      next();
    });
    testApp.get('/admin-only', requireAuth, requireRole(UserRole.ADMIN), (_req, res) => {
      res.json({ ok: true });
    });

    const custRes = await request(testApp).get('/admin-only');
    assert.equal(custRes.status, 403);
    assert.equal(custRes.body.error, 'Forbidden');
  });

  it('should allow OPERATOR users access to operational endpoints [ADMIN, OPERATOR]', async () => {
    const testApp = express();
    testApp.use((req: Request, _res: Response, next) => {
      req.auth = () => ({
        userId: 'user_operator_test',
        sessionClaims: { metadata: { role: 'OPERATOR' } },
      });
      next();
    });
    testApp.get(
      '/operational-test',
      requireAuth,
      requireRole([UserRole.ADMIN, UserRole.OPERATOR]),
      (_req, res) => {
        res.json({ success: true, authorized: true });
      }
    );

    const response = await request(testApp).get('/operational-test');

    assert.equal(response.status, 200);
    assert.equal(response.body.authorized, true);
  });

  it('should block OPERATOR users from ADMIN-only endpoints with 403 Forbidden', async () => {
    const testApp = express();
    testApp.use((req: Request, _res: Response, next) => {
      req.auth = () => ({
        userId: 'user_operator_test',
        sessionClaims: { metadata: { role: 'OPERATOR' } },
      });
      next();
    });
    testApp.get('/admin-only-test', requireAuth, requireRole(UserRole.ADMIN), (_req, res) => {
      res.json({ ok: true });
    });

    const response = await request(testApp).get('/admin-only-test');

    assert.equal(response.status, 403);
    assert.equal(response.body.error, 'Forbidden');
  });

  it('should allow ADMIN users access to both ADMIN-only and operational endpoints', async () => {
    const testApp = express();
    testApp.use((req: Request, _res: Response, next) => {
      req.auth = () => ({
        userId: 'user_admin_test',
        sessionClaims: { metadata: { role: 'ADMIN' } },
      });
      next();
    });
    testApp.get('/admin-test', requireAuth, requireRole(UserRole.ADMIN), (_req, res) => {
      res.json({ success: true, admin: true });
    });
    testApp.get(
      '/operational-test',
      requireAuth,
      requireRole([UserRole.ADMIN, UserRole.OPERATOR]),
      (_req, res) => {
        res.json({ success: true, operational: true });
      }
    );

    const resAdmin = await request(testApp).get('/admin-test');
    assert.equal(resAdmin.status, 200);
    assert.equal(resAdmin.body.admin, true);

    const resOp = await request(testApp).get('/operational-test');
    assert.equal(resOp.status, 200);
    assert.equal(resOp.body.operational, true);
  });
});

describe('Database User Synchronization Integration Tests', () => {
  const testClerkId = `test_clerk_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2)}`;

  after(async () => {
    // Clean up test user
    await prisma.user.deleteMany({
      where: { clerkUserId: testClerkId },
    });
  });

  it('should lazily synchronize a new customer into PostgreSQL', async () => {
    const simulatedAuth = {
      userId: testClerkId,
      sessionClaims: {
        email: `${testClerkId}@test.local`,
        name: 'Test Customer',
        metadata: { role: 'CUSTOMER' },
      },
    };

    const syncedUser = await syncUserRecord(
      simulatedAuth as unknown as NonNullable<Request['auth']>
    );

    assert.ok(syncedUser.id);
    assert.equal(syncedUser.clerkUserId, testClerkId);
    assert.equal(syncedUser.role, UserRole.CUSTOMER);

    // Verify in database directly
    const dbRecord = await prisma.user.findUnique({
      where: { clerkUserId: testClerkId },
    });
    assert.ok(dbRecord);
    assert.equal(dbRecord.email, `${testClerkId}@test.local`);
    assert.equal(dbRecord.role, 'CUSTOMER');
  });

  it('should synchronize role elevation to OPERATOR when Clerk metadata specifies OPERATOR', async () => {
    const operatorAuth = {
      userId: testClerkId,
      sessionClaims: {
        email: `${testClerkId}@test.local`,
        name: 'Test Operator',
        metadata: { role: 'OPERATOR' },
      },
    };

    const syncedUser = await syncUserRecord(operatorAuth as unknown as NonNullable<Request['auth']>);

    assert.equal(syncedUser.role, UserRole.OPERATOR);

    const dbRecord = await prisma.user.findUnique({
      where: { clerkUserId: testClerkId },
    });
    assert.ok(dbRecord);
    assert.equal(dbRecord.role, 'OPERATOR');
  });

  it('should synchronize role elevation to ADMIN when Clerk metadata updates', async () => {
    const updatedAuth = {
      userId: testClerkId,
      sessionClaims: {
        email: `${testClerkId}@test.local`,
        name: 'Promoted Admin',
        metadata: { role: 'ADMIN' },
      },
    };

    const syncedUser = await syncUserRecord(updatedAuth as unknown as NonNullable<Request['auth']>);

    assert.equal(syncedUser.role, UserRole.ADMIN);

    const dbRecord = await prisma.user.findUnique({
      where: { clerkUserId: testClerkId },
    });
    assert.ok(dbRecord);
    assert.equal(dbRecord.role, 'ADMIN');
  });
});
