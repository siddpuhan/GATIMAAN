import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../db/client.js';
import { appointmentService } from '../services/appointmentService.js';
import { notificationDeliveryService } from '../services/notificationDeliveryService.js';
import request from 'supertest';
import { createApp } from '../app.js';

describe('Appointment booking and check-in', () => {
  const run = `${process.pid}${Date.now()}`;
  let serviceId: string;
  let userA: string;
  let userB: string;
  let slotId: string;
  let bookedId: string;
  let owner: string;

  before(async () => {
    const service = await prisma.service.create({ data: { code: `A${run.slice(-8)}`, name: 'Appointment test', prefix: 'AT', isActive: true } });
    serviceId = service.id;
    userA = (await prisma.user.create({ data: { email: `appt-a-${run}@example.com` } })).id;
    userB = (await prisma.user.create({ data: { email: `appt-b-${run}@example.com` } })).id;
    const now = Date.now();
    slotId = (await appointmentService.createSlot({ serviceId, startsAt: new Date(now + 60_000).toISOString(), endsAt: new Date(now + 31 * 60_000).toISOString(), capacity: 1 })).id;
  });
  after(async () => {
    notificationDeliveryService.stop();
    await notificationDeliveryService.processDueJobs();
    const appointments = await prisma.appointment.findMany({ where: { slot: { serviceId } }, select: { id: true, ticketId: true } });
    await prisma.notificationJob.deleteMany({ where: { OR: [{ userId: { in: [userA, userB] } }, { ticketId: { in: appointments.map((a) => a.ticketId).filter((v): v is string => Boolean(v)) } }] } });
    await prisma.notification.deleteMany({ where: { userId: { in: [userA, userB] } } });
    await prisma.appointment.deleteMany({ where: { slot: { serviceId } } });
    await prisma.ticket.deleteMany({ where: { serviceId } });
    await prisma.appointmentSlot.deleteMany({ where: { serviceId } });
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    await prisma.service.deleteMany({ where: { id: serviceId } });
  });

  it('prevents simultaneous bookings from exceeding capacity and queues an email', async () => {
    const results = await Promise.allSettled([appointmentService.book(slotId, userA), appointmentService.book(slotId, userB)]);
    const successful = results.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof appointmentService.book>>> => r.status === 'fulfilled');
    assert.equal(successful.length, 1);
    assert.equal(results.filter((r) => r.status === 'rejected').length, 1);
    bookedId = successful[0].value.id;
    owner = (await prisma.appointment.findUniqueOrThrow({ where: { id: bookedId } })).userId;
    assert.equal((await appointmentService.listSlots(serviceId))[0].available, 0);
    assert.equal(await prisma.notificationJob.count({ where: { idempotencyKey: { startsWith: `appointment:${bookedId}:APPOINTMENT_BOOKED:` } } }), 1);
  });

  it('rejects overlapping slots for the same service', async () => {
    const slot = await prisma.appointmentSlot.findUniqueOrThrow({ where: { id: slotId } });
    await assert.rejects(() => appointmentService.createSlot({ serviceId, startsAt: new Date(slot.startsAt.getTime() + 60_000).toISOString(), endsAt: new Date(slot.endsAt.getTime() + 60_000).toISOString(), capacity: 1 }));
  });

  it('rejects another user and creates only one ticket for simultaneous check-ins', async () => {
    const other = owner === userA ? userB : userA;
    await assert.rejects(() => appointmentService.checkIn(bookedId, other));
    const results = await Promise.allSettled([appointmentService.checkIn(bookedId, owner), appointmentService.checkIn(bookedId, owner)]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const appointment = await prisma.appointment.findUniqueOrThrow({ where: { id: bookedId } });
    assert.equal(appointment.status, 'CHECKED_IN');
    assert.ok(appointment.ticketId);
    assert.equal(await prisma.ticket.count({ where: { id: appointment.ticketId! } }), 1);
  });

  it('releases a cancelled slot and prevents other users cancelling it', async () => {
    const slot = await appointmentService.createSlot({ serviceId, startsAt: new Date(Date.now() + 3600_000).toISOString(), endsAt: new Date(Date.now() + 5400_000).toISOString(), capacity: 1 });
    const booking = await appointmentService.book(slot.id, userA);
    await assert.rejects(() => appointmentService.cancel(booking.id, userB));
    await appointmentService.cancel(booking.id, userA);
    assert.equal((await appointmentService.listSlots(serviceId)).find((s) => s.id === slot.id)?.available, 1);
  });

  it('reschedules safely and invalidates the previous reminder', async () => {
    const oldSlot = await appointmentService.createSlot({ serviceId, startsAt: new Date(Date.now() + 2 * 86400_000).toISOString(), endsAt: new Date(Date.now() + 2 * 86400_000 + 1800_000).toISOString(), capacity: 1 });
    const newSlot = await appointmentService.createSlot({ serviceId, startsAt: new Date(Date.now() + 3 * 86400_000).toISOString(), endsAt: new Date(Date.now() + 3 * 86400_000 + 1800_000).toISOString(), capacity: 1 });
    const booking = await appointmentService.book(oldSlot.id, userA);
    await assert.rejects(() => appointmentService.reschedule(booking.id, newSlot.id, userB));
    const updated = await appointmentService.reschedule(booking.id, newSlot.id, userA);
    assert.equal(updated.slotId, newSlot.id);
    assert.equal((await appointmentService.listSlots(serviceId)).find((s) => s.id === oldSlot.id)?.available, 1);
    const reminders = await prisma.notificationJob.findMany({ where: { idempotencyKey: { startsWith: `appointment:${booking.id}:reminder:` } } });
    assert.equal(reminders.length, 2);
    assert.equal(reminders.find((j) => j.idempotencyKey.includes(oldSlot.id))?.status, 'FAILED');
    assert.equal(reminders.find((j) => j.idempotencyKey.includes(newSlot.id))?.status, 'PENDING');
    await appointmentService.cancel(booking.id, userA);
    assert.equal((await prisma.notificationJob.findFirstOrThrow({ where: { idempotencyKey: { contains: `reminder:${newSlot.id}` } } })).status, 'FAILED');
  });

  it('enforces capacity and closed slots and marks missed appointments after the grace period', async () => {
    const slot = await appointmentService.createSlot({ serviceId, startsAt: new Date(Date.now() + 4 * 86400_000).toISOString(), endsAt: new Date(Date.now() + 4 * 86400_000 + 1800_000).toISOString(), capacity: 1 });
    const booking = await appointmentService.book(slot.id, userA);
    await assert.rejects(() => appointmentService.updateSlot(slot.id, { capacity: 0 }));
    await appointmentService.updateSlot(slot.id, { isActive: false });
    await assert.rejects(() => appointmentService.book(slot.id, userB));
    assert.equal(await appointmentService.markExpiredNoShows(new Date(new Date(slot.endsAt).getTime() + 16 * 60_000), booking.id), 1);
    assert.equal((await prisma.appointment.findUniqueOrThrow({ where: { id: booking.id } })).status, 'NO_SHOW');
    await assert.rejects(() => appointmentService.checkIn(booking.id, userA));
  });

  it('does not overbook when two appointments move to the same last place', async () => {
    const create = async (day: number) => appointmentService.createSlot({ serviceId, startsAt: new Date(Date.now() + day * 86400_000).toISOString(), endsAt: new Date(Date.now() + day * 86400_000 + 1800_000).toISOString(), capacity: 1 });
    const first = await create(5);
    const second = await create(6);
    const target = await create(7);
    const a = await appointmentService.book(first.id, userA);
    const b = await appointmentService.book(second.id, userB);
    const results = await Promise.allSettled([appointmentService.reschedule(a.id, target.id, userA), appointmentService.reschedule(b.id, target.id, userB)]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await prisma.appointment.count({ where: { slotId: target.id, status: 'BOOKED' } }), 1);
  });

  it('rejects unauthenticated slot management and rescheduling requests', async () => {
    const app = createApp();
    await request(app).get(`/api/admin/appointment-slots?serviceId=${serviceId}`).expect(401);
    await request(app).patch(`/api/appointment-slots/${slotId}`).send({ isActive: false }).expect(401);
    await request(app).post(`/api/appointments/${bookedId}/reschedule`).send({ slotId }).expect(401);
  });
});
