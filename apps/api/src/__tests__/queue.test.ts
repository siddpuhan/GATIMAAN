import { describe, it, after, before } from 'node:test';
import assert from 'node:assert/strict';
import express, { Request, Response } from 'express';
import request from 'supertest';
import { createApp } from '../app.js';
import { ticketsRouter } from '../routes/tickets.js';
import { countersRouter } from '../routes/counters.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { prisma } from '../db/client.js';

describe('Queue Engine & Ticket Lifecycle Integration Tests', () => {
  const randomSuffix = Math.floor(Math.random() * 9000) + 1000;
  const activeServiceCode = `QACT${randomSuffix}`;
  const inactiveServiceCode = `QINA${randomSuffix}`;
  const counterNumber1 = 70000 + (randomSuffix % 4000);
  const counterNumber2 = 75000 + (randomSuffix % 4000);

  const adminClerkId1 = `test_admin_q1_${randomSuffix}`;
  const adminEmail1 = `admin_q1_${randomSuffix}@test.local`;
  const adminClerkId2 = `test_admin_q2_${randomSuffix}`;
  const adminEmail2 = `admin_q2_${randomSuffix}@test.local`;
  const operatorClerkId = `test_op_q_${randomSuffix}`;
  const operatorEmail = `op_q_${randomSuffix}@test.local`;
  const custClerkId = `test_cust_q_${randomSuffix}`;
  const custEmail = `cust_q_${randomSuffix}@test.local`;

  let activeServiceId: string;
  let inactiveServiceId: string;
  let counterId1: string;
  let counterId2: string;
  let adminUserId1: string;
  let adminUserId2: string;

  function createAdminApp(operatorClerkId = adminClerkId1, operatorEmail = adminEmail1) {
    const app = express();
    app.use(express.json());
    app.use((req: Request, _res: Response, next) => {
      req.auth = () => ({
        userId: operatorClerkId,
        sessionClaims: {
          email: operatorEmail,
          name: `Admin Operator ${operatorClerkId}`,
          metadata: { role: 'ADMIN' },
        },
      });
      next();
    });
    app.use('/', countersRouter);
    app.use('/', ticketsRouter);
    app.use(errorHandler);
    return app;
  }

  function createOperatorApp(opClerkId = operatorClerkId, opEmail = operatorEmail) {
    const app = express();
    app.use(express.json());
    app.use((req: Request, _res: Response, next) => {
      req.auth = () => ({
        userId: opClerkId,
        sessionClaims: {
          email: opEmail,
          name: `Operator User ${opClerkId}`,
          publicMetadata: { role: 'OPERATOR' },
        },
      });
      next();
    });
    app.use('/', countersRouter);
    app.use('/', ticketsRouter);
    app.use(errorHandler);
    return app;
  }

  function createCustomerApp() {
    const app = express();
    app.use(express.json());
    app.use((req: Request, _res: Response, next) => {
      req.auth = () => ({
        userId: custClerkId,
        sessionClaims: {
          email: custEmail,
          metadata: { role: 'CUSTOMER' },
        },
      });
      next();
    });
    app.use('/', countersRouter);
    app.use('/', ticketsRouter);
    app.use(errorHandler);
    return app;
  }

  before(async () => {
    // 1. Create active test service
    const activeSvc = await prisma.service.create({
      data: {
        code: activeServiceCode,
        name: `Active Test Queue Service ${randomSuffix}`,
        prefix: `Q${randomSuffix.toString().slice(0, 2)}`,
        avgDurationMinutes: 10,
        priority: 1,
        isActive: true,
      },
    });
    activeServiceId = activeSvc.id;

    // 2. Create inactive test service
    const inactSvc = await prisma.service.create({
      data: {
        code: inactiveServiceCode,
        name: `Inactive Test Queue Service ${randomSuffix}`,
        prefix: `QI`,
        avgDurationMinutes: 10,
        priority: 1,
        isActive: false,
      },
    });
    inactiveServiceId = inactSvc.id;

    // 3. Create test counters
    const c1 = await prisma.counter.create({
      data: {
        counterNumber: counterNumber1,
        name: `Queue Desk 1 - ${randomSuffix}`,
        isActive: true,
      },
    });
    counterId1 = c1.id;

    const c2 = await prisma.counter.create({
      data: {
        counterNumber: counterNumber2,
        name: `Queue Desk 2 - ${randomSuffix}`,
        isActive: true,
      },
    });
    counterId2 = c2.id;

    // 4. Ensure admin users exist in local DB
    const adminUser1 = await prisma.user.upsert({
      where: { clerkUserId: adminClerkId1 },
      update: { role: 'ADMIN', email: adminEmail1 },
      create: {
        clerkUserId: adminClerkId1,
        email: adminEmail1,
        name: 'Admin Operator 1',
        role: 'ADMIN',
      },
    });
    adminUserId1 = adminUser1.id;

    const adminUser2 = await prisma.user.upsert({
      where: { clerkUserId: adminClerkId2 },
      update: { role: 'ADMIN', email: adminEmail2 },
      create: {
        clerkUserId: adminClerkId2,
        email: adminEmail2,
        name: 'Admin Operator 2',
        role: 'ADMIN',
      },
    });
    adminUserId2 = adminUser2.id;
  });



  describe('Ticket Issuance (POST /api/tickets/issue)', () => {
    it('should reject unauthenticated request to POST /api/tickets/issue with 401', async () => {
      const app = createApp();
      const res = await request(app)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId });

      assert.equal(res.status, 401);
      assert.equal(res.body.error, 'Unauthorized');
    });

    it('should reject ticket issuance for nonexistent service with 404', async () => {
      const customerApp = createCustomerApp();
      const res = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: '00000000-0000-0000-0000-000000000000' });

      assert.equal(res.status, 404);
      assert.equal(res.body.error, 'NotFoundError');
    });

    it('should reject ticket issuance for inactive service with 400', async () => {
      const customerApp = createCustomerApp();
      const res = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: inactiveServiceId });

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'BadRequestError');
    });

    it('should reject a citizen-selected priority above normal', async () => {
      const res = await request(createCustomerApp())
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId, priority: 5 });
      assert.equal(res.status, 400);
    });

    it('should issue first ticket sequentially with prefix and 001', async () => {
      const customerApp = createCustomerApp();
      const res = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId });

      assert.equal(res.status, 201);
      assert.ok(res.body.id);
      assert.equal(res.body.serviceId, activeServiceId);
      assert.equal(res.body.status, 'WAITING');
      assert.ok(res.body.ticketNumber.endsWith('001'));
    });

    it('should issue second ticket sequentially with prefix and 002', async () => {
      const customerApp = createCustomerApp();
      const res = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId });

      assert.equal(res.status, 201);
      assert.ok(res.body.ticketNumber.endsWith('002'));
    });

    it('should issue tickets concurrently without duplicate numbers or collisions', async () => {
      const customerApp = createCustomerApp();
      const promises = [
        request(customerApp).post('/api/tickets/issue').send({ serviceId: activeServiceId }),
        request(customerApp).post('/api/tickets/issue').send({ serviceId: activeServiceId }),
        request(customerApp).post('/api/tickets/issue').send({ serviceId: activeServiceId }),
      ];

      const responses = await Promise.all(promises);
      const ticketNumbers = responses.map((r) => {
        assert.equal(r.status, 201);
        return r.body.ticketNumber;
      });

      // Ensure all 3 ticket numbers are completely distinct
      const uniqueNumbers = new Set(ticketNumbers);
      assert.equal(uniqueNumbers.size, 3);
    });

    it('should associate authenticated customer user ID when issuing ticket with auth context', async () => {
      const customerApp = createCustomerApp();
      const res = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId });

      assert.equal(res.status, 201);
      assert.ok(res.body.id);
      assert.ok(res.body.userId, 'Expected ticket to have associated userId when authenticated');
    });
  });

  describe('Queue Position & Status (GET /api/tickets/:id/position)', () => {
    let ticket1Id: string;
    let ticket2Id: string;
    let priorityTicketId: string;

    before(async () => {
      // Clear tickets for clean position calculation
      await prisma.ticket.deleteMany({
        where: { serviceId: activeServiceId },
      });

      const customerApp = createCustomerApp();
      const t1 = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId, priority: 1 });
      ticket1Id = t1.body.id;

      const t2 = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId, priority: 1 });
      ticket2Id = t2.body.id;

      // Higher priority ticket issued later
      const tPriority = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId });
      priorityTicketId = tPriority.body.id;
      await prisma.ticket.update({ where: { id: priorityTicketId }, data: { priority: 5 } });
    });

    it('should calculate correct position taking priority rank into account', async () => {
      const app = createCustomerApp();

      // Priority 5 ticket should jump ahead of priority 1 tickets
      const resPriority = await request(app).get(`/api/tickets/${priorityTicketId}/position`);
      assert.equal(resPriority.status, 200);
      assert.equal(resPriority.body.position, 1);
      assert.equal(resPriority.body.aheadCount, 0);

      // Ticket 1 (priority 1, created earlier) is position 2
      const resT1 = await request(app).get(`/api/tickets/${ticket1Id}/position`);
      assert.equal(resT1.status, 200);
      assert.equal(resT1.body.position, 2);
      assert.equal(resT1.body.aheadCount, 1);

      // Ticket 2 (priority 1, created later) is position 3
      const resT2 = await request(app).get(`/api/tickets/${ticket2Id}/position`);
      assert.equal(resT2.status, 200);
      assert.equal(resT2.body.position, 3);
      assert.equal(resT2.body.aheadCount, 2);
    });
  });

  describe('Desk Operations Authorization', () => {
    it('should reject unauthenticated request to POST /api/tickets/call-next with 401', async () => {
      const app = createApp();
      const res = await request(app)
        .post('/api/tickets/call-next')
        .send({ counterId: counterId1 });

      assert.equal(res.status, 401);
      assert.equal(res.body.error, 'Unauthorized');
    });

    it('should reject CUSTOMER role from POST /api/tickets/call-next with 403', async () => {
      const customerApp = createCustomerApp();
      const res = await request(customerApp)
        .post('/api/tickets/call-next')
        .send({ counterId: counterId1 });

      assert.equal(res.status, 403);
      assert.equal(res.body.error, 'Forbidden');
    });

    it('should reject call-next if target counter is inactive', async () => {
      // Mark counter 1 as inactive
      await prisma.counter.update({
        where: { id: counterId1 },
        data: { isActive: false },
      });

      const adminApp = createAdminApp(adminClerkId1, adminEmail1);
      const res = await request(adminApp)
        .post('/api/tickets/call-next')
        .send({ counterId: counterId1 });

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'BadRequestError');
      assert.ok(res.body.message.includes('is inactive'));

      // Restore counter 1 active status
      await prisma.counter.update({
        where: { id: counterId1 },
        data: { isActive: true },
      });
    });
  });

  describe('Full Desk Calling Lifecycle & State Machine', () => {
    let lifecycleTicketId: string;

    before(async () => {
      // Clear tickets
      await prisma.ticket.deleteMany({
        where: { serviceId: activeServiceId },
      });

      // Open counter session for Operator 1 on Counter 1
      await prisma.counterSession.create({
        data: {
          counterId: counterId1,
          userId: adminUserId1,
          isActive: true,
          openedAt: new Date(),
        },
      });

      // Issue a waiting ticket
      const customerApp = createCustomerApp();
      const res = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId });
      lifecycleTicketId = res.body.id;
    });

    it('should allow active operator to call next ticket (WAITING -> CALLED)', async () => {
      const adminApp = createAdminApp(adminClerkId1, adminEmail1);
      const res = await request(adminApp)
        .post('/api/tickets/call-next')
        .send({ counterId: counterId1, serviceId: activeServiceId });

      assert.equal(res.status, 200);
      assert.ok(res.body.ticket);
      assert.equal(res.body.ticket.id, lifecycleTicketId);
      assert.equal(res.body.ticket.status, 'CALLED');
      assert.equal(res.body.ticket.counterId, counterId1);
      assert.ok(res.body.ticket.calledAt);
    });

    it('should reject calling next ticket while counter already has active CALLED ticket', async () => {
      const adminApp = createAdminApp(adminClerkId1, adminEmail1);
      const res = await request(adminApp)
        .post('/api/tickets/call-next')
        .send({ counterId: counterId1, serviceId: activeServiceId });

      assert.equal(res.status, 409);
      assert.equal(res.body.error, 'ConflictError');
      assert.ok(res.body.message.includes('already has an active ticket'));
    });

    it('should reject completing a ticket that is in CALLED state (invalid transition)', async () => {
      const adminApp = createAdminApp(adminClerkId1, adminEmail1);
      const res = await request(adminApp)
        .post(`/api/tickets/${lifecycleTicketId}/complete`)
        .send({ counterId: counterId1 });

      assert.equal(res.status, 409);
      assert.equal(res.body.error, 'ConflictError');
      assert.ok(res.body.message.includes('Must be \'SERVING\''));
    });

    it('should start serving the called ticket (CALLED -> SERVING)', async () => {
      const adminApp = createAdminApp(adminClerkId1, adminEmail1);
      const res = await request(adminApp)
        .post(`/api/tickets/${lifecycleTicketId}/serve`)
        .send({ counterId: counterId1 });

      assert.equal(res.status, 200);
      assert.equal(res.body.ticket.status, 'SERVING');
      assert.ok(res.body.ticket.servedAt);
    });

    it('should reject wrong counter from serving/completing ticket', async () => {
      // Open session on Counter 2 for Operator 2
      await prisma.counterSession.create({
        data: {
          counterId: counterId2,
          userId: adminUserId2,
          isActive: true,
          openedAt: new Date(),
        },
      });

      const adminApp2 = createAdminApp(adminClerkId2, adminEmail2);
      const res = await request(adminApp2)
        .post(`/api/tickets/${lifecycleTicketId}/complete`)
        .send({ counterId: counterId2 });

      assert.equal(res.status, 409);
      assert.equal(res.body.error, 'ConflictError');
      assert.ok(res.body.message.includes('assigned to another counter'));
    });

    it('should complete the serving ticket (SERVING -> COMPLETED)', async () => {
      const adminApp = createAdminApp(adminClerkId1, adminEmail1);
      const res = await request(adminApp)
        .post(`/api/tickets/${lifecycleTicketId}/complete`)
        .send({ counterId: counterId1 });

      assert.equal(res.status, 200);
      assert.equal(res.body.ticket.status, 'COMPLETED');
      assert.ok(res.body.ticket.completedAt);
    });

    it('should return position 0 for completed ticket', async () => {
      const res = await request(createCustomerApp()).get(`/api/tickets/${lifecycleTicketId}/position`);
      assert.equal(res.status, 200);
      assert.equal(res.body.position, 0);
      assert.equal(res.body.aheadCount, 0);
      assert.equal(res.body.status, 'COMPLETED');
    });
  });

  describe('Skip / No-Show & Ticket Cancellation', () => {
    it('should allow skipping a CALLED ticket (CALLED -> NO_SHOW)', async () => {
      const customerApp = createCustomerApp();
      await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId });

      const adminApp = createAdminApp(adminClerkId1, adminEmail1);
      const callRes = await request(adminApp)
        .post('/api/tickets/call-next')
        .send({ counterId: counterId1, serviceId: activeServiceId });

      assert.equal(callRes.status, 200, `Call Next Error: ${JSON.stringify(callRes.body)}`);
      assert.ok(callRes.body.ticket);
      const ticketIdToSkip = callRes.body.ticket.id;

      const skipRes = await request(adminApp)
        .post(`/api/tickets/${ticketIdToSkip}/skip`)
        .send({ counterId: counterId1 });

      assert.equal(skipRes.status, 200, `Skip Error: ${JSON.stringify(skipRes.body)}`);
      assert.equal(skipRes.body.ticket.status, 'NO_SHOW');
    });

    it('should allow cancelling a WAITING ticket (WAITING -> CANCELLED)', async () => {
      const customerApp = createCustomerApp();
      const t = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId });

      const cancelRes = await request(customerApp)
        .post(`/api/tickets/${t.body.id}/cancel`);

      assert.equal(cancelRes.status, 200, `Cancel Error: ${JSON.stringify(cancelRes.body)}`);
      assert.equal(cancelRes.body.ticket.status, 'CANCELLED');
      assert.ok(cancelRes.body.ticket.cancelledAt);
    });

    it('should allow cancelling a ticket using human-facing ticketNumber', async () => {
      const customerApp = createCustomerApp();
      const t = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId });

      const cancelRes = await request(customerApp)
        .post(`/api/tickets/${t.body.ticketNumber}/cancel`);

      assert.equal(cancelRes.status, 200, `Cancel Error: ${JSON.stringify(cancelRes.body)}`);
      assert.equal(cancelRes.body.ticket.status, 'CANCELLED');
      assert.equal(cancelRes.body.ticket.id, t.body.id);
    });
  });

  describe('Ticket Retrieval & Track Token (Dual UUID / ticketNumber Resolution)', () => {
    let testTicketUuid: string;
    let testTicketNumber: string;

    before(async () => {
      const customerApp = createCustomerApp();
      const res = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId, priority: 1 });
      testTicketUuid = res.body.id;
      testTicketNumber = res.body.ticketNumber;
    });

    it('should retrieve ticket details using database UUID', async () => {
      const app = createCustomerApp();
      const res = await request(app).get(`/api/tickets/${testTicketUuid}`);
      assert.equal(res.status, 200);
      assert.equal(res.body.id, testTicketUuid);
      assert.equal(res.body.ticketNumber, testTicketNumber);
    });

    it('requires authentication and denies a different customer access or cancellation', async () => {
      const unauthenticated = createApp();
      assert.equal((await request(unauthenticated).get(`/api/tickets/${testTicketUuid}`)).status, 401);
      assert.equal((await request(unauthenticated).post(`/api/tickets/${testTicketUuid}/cancel`)).status, 401);

      const otherCustomer = express();
      otherCustomer.use(express.json());
      otherCustomer.use((req: Request, _res: Response, next) => {
        req.auth = () => ({
          userId: `other_${randomSuffix}`,
          sessionClaims: { email: `other_${randomSuffix}@test.local`, metadata: { role: 'CUSTOMER' } },
        });
        next();
      });
      otherCustomer.use('/', ticketsRouter);
      otherCustomer.use(errorHandler);

      assert.equal((await request(otherCustomer).get(`/api/tickets/${testTicketUuid}`)).status, 403);
      assert.equal((await request(otherCustomer).get(`/api/tickets/${testTicketUuid}/position`)).status, 403);
      assert.equal((await request(otherCustomer).post(`/api/tickets/${testTicketUuid}/cancel`)).status, 403);
      await prisma.user.deleteMany({ where: { clerkUserId: `other_${randomSuffix}` } });
    });

    it('should retrieve ticket details using human-facing ticketNumber (exact and lowercase)', async () => {
      const app = createCustomerApp();

      // Exact case (e.g. A001)
      const resExact = await request(app).get(`/api/tickets/${testTicketNumber}`);
      assert.equal(resExact.status, 200);
      assert.equal(resExact.body.id, testTicketUuid);
      assert.equal(resExact.body.ticketNumber, testTicketNumber);

      // Lowercase (e.g. a001)
      const resLower = await request(app).get(`/api/tickets/${testTicketNumber.toLowerCase()}`);
      assert.equal(resLower.status, 200);
      assert.equal(resLower.body.id, testTicketUuid);
      assert.equal(resLower.body.ticketNumber, testTicketNumber);
    });

    it('should calculate queue position using human-facing ticketNumber', async () => {
      const app = createCustomerApp();
      const res = await request(app).get(`/api/tickets/${testTicketNumber}/position`);
      assert.equal(res.status, 200);
      assert.equal(res.body.ticketId, testTicketUuid);
      assert.equal(res.body.ticketNumber, testTicketNumber);
      assert.ok(typeof res.body.position === 'number');
    });

    it('should return 404 for invalid/non-existent identifier (both invalid UUID and invalid token)', async () => {
      const app = createCustomerApp();

      // Non-existent UUID
      const resUuid = await request(app).get('/api/tickets/00000000-0000-0000-0000-000000000000');
      assert.equal(resUuid.status, 404);

      // Non-existent token number
      const resToken = await request(app).get('/api/tickets/NONEXISTENT999');
      assert.equal(resToken.status, 404);

      // Non-existent position lookup
      const resPos = await request(app).get('/api/tickets/NONEXISTENT999/position');
      assert.equal(resPos.status, 404);
    });
  });

  describe('High-Concurrency Call-Next Protection (FOR UPDATE SKIP LOCKED)', () => {
    it('should ensure two concurrent call-next requests dequeue distinct tickets', async () => {
      const customerApp = createCustomerApp();

      // Clear tickets
      await prisma.ticket.deleteMany({
        where: { serviceId: activeServiceId },
      });

      // Issue 2 tickets
      const t1 = await request(customerApp).post('/api/tickets/issue').send({ serviceId: activeServiceId });
      const t2 = await request(customerApp).post('/api/tickets/issue').send({ serviceId: activeServiceId });

      assert.equal(t1.status, 201);
      assert.equal(t2.status, 201);

      // Concurrent call-next from Operator 1 (Counter 1) and Operator 2 (Counter 2)
      const adminApp1 = createAdminApp(adminClerkId1, adminEmail1);
      const adminApp2 = createAdminApp(adminClerkId2, adminEmail2);

      const [res1, res2] = await Promise.all([
        request(adminApp1).post('/api/tickets/call-next').send({ counterId: counterId1, serviceId: activeServiceId }),
        request(adminApp2).post('/api/tickets/call-next').send({ counterId: counterId2, serviceId: activeServiceId }),
      ]);

      assert.equal(res1.status, 200, `Concurrency Res1 Error: ${JSON.stringify(res1.body)}`);
      assert.equal(res2.status, 200, `Concurrency Res2 Error: ${JSON.stringify(res2.body)}`);
      assert.ok(res1.body.ticket);
      assert.ok(res2.body.ticket);

      // Verify they got completely distinct tickets
      assert.notEqual(res1.body.ticket.id, res2.body.ticket.id);
      assert.notEqual(res1.body.ticket.ticketNumber, res2.body.ticket.ticketNumber);

      // Verify counters match respective operator requests
      assert.equal(res1.body.ticket.counterId, counterId1);
      assert.equal(res2.body.ticket.counterId, counterId2);
    });
  });

  describe('OPERATOR Role End-to-End Integration Workflow', () => {
    let opTicketId: string;

    it('should allow OPERATOR to open counter session, call next citizen, serve, and complete ticket', async () => {
      const operatorApp = createOperatorApp();
      const customerApp = createCustomerApp();

      // 1. Clear existing tickets and sessions on Counter 2
      await prisma.ticket.deleteMany({ where: { serviceId: activeServiceId } });
      await prisma.counterSession.deleteMany({ where: { counterId: counterId2 } });

      // 2. OPERATOR opens Counter 2 session via API
      const openRes = await request(operatorApp)
        .post(`/api/counters/${counterId2}/open`);

      assert.equal(openRes.status, 200, `Open error: ${JSON.stringify(openRes.body)}`);
      assert.equal(openRes.body.message, 'Counter opened successfully');
      assert.ok(openRes.body.session);
      assert.equal(openRes.body.session.counterId, counterId2);
      assert.equal(openRes.body.session.isActive, true);

      // 3. CUSTOMER issues ticket
      const issueRes = await request(customerApp)
        .post('/api/tickets/issue')
        .send({ serviceId: activeServiceId });

      assert.equal(issueRes.status, 201);
      opTicketId = issueRes.body.id;

      // 4. OPERATOR calls next waiting ticket to Counter 2
      const callRes = await request(operatorApp)
        .post('/api/tickets/call-next')
        .send({ counterId: counterId2, serviceId: activeServiceId });

      assert.equal(callRes.status, 200, `Call next error: ${JSON.stringify(callRes.body)}`);
      assert.ok(callRes.body.ticket);
      assert.equal(callRes.body.ticket.id, opTicketId);
      assert.equal(callRes.body.ticket.status, 'CALLED');
      assert.equal(callRes.body.ticket.counterId, counterId2);

      // 5. OPERATOR starts serving the citizen
      const serveRes = await request(operatorApp)
        .post(`/api/tickets/${opTicketId}/serve`)
        .send({ counterId: counterId2 });

      assert.equal(serveRes.status, 200, `Serve error: ${JSON.stringify(serveRes.body)}`);
      assert.equal(serveRes.body.ticket.status, 'SERVING');

      // 6. OPERATOR completes the service
      const completeRes = await request(operatorApp)
        .post(`/api/tickets/${opTicketId}/complete`)
        .send({ counterId: counterId2 });

      assert.equal(completeRes.status, 200, `Complete error: ${JSON.stringify(completeRes.body)}`);
      assert.equal(completeRes.body.ticket.status, 'COMPLETED');

      // 7. OPERATOR closes the counter session
      const closeRes = await request(operatorApp)
        .post(`/api/counters/${counterId2}/close`);

      assert.equal(closeRes.status, 200, `Close error: ${JSON.stringify(closeRes.body)}`);
      assert.equal(closeRes.body.session.isActive, false);

      // 8. In seamless Queue Desk, calling next on an active counter automatically ensures session
      const callAfterCloseRes = await request(operatorApp)
        .post('/api/tickets/call-next')
        .send({ counterId: counterId2, serviceId: activeServiceId });

      assert.equal(callAfterCloseRes.status, 200);
      assert.equal(callAfterCloseRes.body.message, 'No waiting tickets in queue');
    });
  });

  after(async () => {
    // Clean up test tickets, counter sessions, counters, and services
    await prisma.ticket.deleteMany({
      where: {
        OR: [
          { serviceId: activeServiceId },
          { serviceId: inactiveServiceId },
          { counterId: counterId1 },
          { counterId: counterId2 },
        ],
      },
    });
    await prisma.counterSession.deleteMany({
      where: {
        OR: [{ counterId: counterId1 }, { counterId: counterId2 }],
      },
    });
    await prisma.counter.deleteMany({
      where: {
        id: { in: [counterId1, counterId2] },
      },
    });
    await prisma.service.deleteMany({
      where: {
        id: { in: [activeServiceId, inactiveServiceId] },
      },
    });
    await prisma.user.deleteMany({
      where: {
        clerkUserId: { in: [adminClerkId1, adminClerkId2, operatorClerkId, custClerkId] },
      },
    });
  });
});
