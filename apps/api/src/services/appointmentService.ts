import { AppointmentDTO, AppointmentSlotDTO, CreateAppointmentSlotInput, NotificationChannel, NotificationEventType, NotificationJobStatus } from '@gatimaan/shared';
import { prisma } from '../db/client.js';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/appErrors.js';
import { notificationDeliveryService } from './notificationDeliveryService.js';
import { queueService } from './queueService.js';
import { isDeliverableEmail } from './notifications/piiMask.js';
import { randomUUID } from 'node:crypto';

type Transaction = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type SlotInfo = { id: string; startsAt: Date; endsAt: Date; service: { name: string } };

async function scheduleAppointmentEmail(tx: Transaction, userId: string, appointmentId: string, slot: SlotInfo, kind: 'APPOINTMENT_BOOKED' | 'APPOINTMENT_RESCHEDULED'): Promise<void> {
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
  const email = isDeliverableEmail(user.email) ? user.email : null;
  const suffix = randomUUID();
  const start = slot.startsAt.toISOString();
  const base = { userId, channel: NotificationChannel.EMAIL, recipient: email,
    status: email ? NotificationJobStatus.PENDING : NotificationJobStatus.FAILED,
    lastError: email ? null : 'Missing citizen email address' };
  await tx.notificationJob.create({ data: { ...base, eventType: kind,
    subject: `GATIMAAN appointment ${kind === 'APPOINTMENT_BOOKED' ? 'confirmed' : 'rescheduled'} — ${slot.service.name}`,
    message: `Your appointment for ${slot.service.name} is ${kind === 'APPOINTMENT_BOOKED' ? 'confirmed' : 'rescheduled'}.\nStart time (UTC): ${start}\nPlease check in from 15 minutes before until 15 minutes after the slot ends.`,
    idempotencyKey: `appointment:${appointmentId}:${kind}:${slot.id}:${suffix}` } });
  const reminderAt = new Date(slot.startsAt.getTime() - 24 * 60 * 60_000);
  if (reminderAt > new Date()) {
    await tx.notificationJob.create({ data: { ...base, eventType: NotificationEventType.APPOINTMENT_REMINDER,
      subject: `GATIMAAN appointment reminder — ${slot.service.name}`,
      message: `Reminder: your appointment for ${slot.service.name} starts at ${start} (UTC).`,
      idempotencyKey: `appointment:${appointmentId}:reminder:${slot.id}:${suffix}`, nextAttemptAt: reminderAt } });
  }
}

async function cancelReminders(tx: Transaction, id: string): Promise<void> {
  await tx.notificationJob.updateMany({ where: { idempotencyKey: { startsWith: `appointment:${id}:` }, status: NotificationJobStatus.PENDING },
    data: { status: NotificationJobStatus.FAILED, lastError: 'Notification cancelled because appointment changed' } });
}

export class AppointmentService {
  async createSlot(input: CreateAppointmentSlotInput): Promise<AppointmentSlotDTO> {
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    if (startsAt.getTime() <= Date.now()) throw new BadRequestError('Slot must start in the future');
    try {
      const slot = await prisma.$transaction(async (tx) => {
        const service = await tx.$queryRaw<Array<{ is_active: boolean }>>`SELECT is_active FROM services WHERE id = ${input.serviceId} FOR UPDATE`;
        if (!service[0]?.is_active) throw new BadRequestError('Service is unavailable');
        const overlapping = await tx.appointmentSlot.findFirst({ where: { serviceId: input.serviceId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } } });
        if (overlapping) throw new ConflictError('An appointment slot already overlaps this time');
        return tx.appointmentSlot.create({ data: { serviceId: input.serviceId, startsAt, endsAt, capacity: input.capacity } });
      });
      return { id: slot.id, serviceId: slot.serviceId, startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(), capacity: slot.capacity, available: slot.capacity, isActive: slot.isActive };
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') throw new ConflictError('A slot already exists at this time');
      throw err;
    }
  }

  async listSlots(serviceId: string, includeClosed = false): Promise<AppointmentSlotDTO[]> {
    const rows = await prisma.appointmentSlot.findMany({ where: { serviceId, ...(includeClosed ? {} : { isActive: true, startsAt: { gt: new Date() }, service: { isActive: true } }) }, orderBy: { startsAt: includeClosed ? 'desc' : 'asc' }, take: 100,
      include: { _count: { select: { appointments: { where: { status: { in: ['BOOKED', 'CHECKED_IN'] } } } } } } });
    return rows.map((slot) => ({ id: slot.id, serviceId: slot.serviceId, startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(), capacity: slot.capacity, available: Math.max(0, slot.capacity - slot._count.appointments), isActive: slot.isActive }));
  }

  async book(slotId: string, userId: string): Promise<AppointmentDTO> {
    const result = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM appointment_slots WHERE id = ${slotId} FOR UPDATE`;
      if (!locked.length) throw new NotFoundError('Slot not found');
      const slot = await tx.appointmentSlot.findUniqueOrThrow({ where: { id: slotId }, include: { service: true } });
      if (!slot.isActive || !slot.service.isActive || slot.startsAt <= new Date()) throw new ConflictError('Slot is no longer available');
      const exists = await tx.appointment.findFirst({ where: { slotId, userId, status: { in: ['BOOKED', 'CHECKED_IN'] } } });
      if (exists) throw new ConflictError('You already booked this slot');
      const count = await tx.appointment.count({ where: { slotId, status: { in: ['BOOKED', 'CHECKED_IN'] } } });
      if (count >= slot.capacity) throw new ConflictError('Slot is full');
      const appointment = await tx.appointment.create({ data: { slotId, userId } });
      const date = slot.startsAt.toISOString();
      await scheduleAppointmentEmail(tx, userId, appointment.id, slot, 'APPOINTMENT_BOOKED');
      return { id: appointment.id, slotId, status: appointment.status, ticketId: appointment.ticketId, startsAt: date, endsAt: slot.endsAt.toISOString(), serviceName: slot.service.name, serviceId: slot.serviceId } as AppointmentDTO;
    }, { maxWait: 25000, timeout: 45000 });
    void notificationDeliveryService.processDueJobs();
    return result;
  }

  async listMine(userId: string): Promise<AppointmentDTO[]> {
    const rows = await prisma.appointment.findMany({ where: { userId }, include: { slot: { include: { service: true } } }, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((a) => ({ id: a.id, slotId: a.slotId, status: a.status, ticketId: a.ticketId, startsAt: a.slot.startsAt.toISOString(), endsAt: a.slot.endsAt.toISOString(), serviceName: a.slot.service.name, serviceId: a.slot.serviceId }));
  }

  async cancel(id: string, userId: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const result = await tx.appointment.updateMany({ where: { id, userId, status: 'BOOKED' }, data: { status: 'CANCELLED' } });
      if (!result.count) throw new ConflictError('Appointment not found or cannot be cancelled');
      await cancelReminders(tx, id);
    });
  }

  async reschedule(id: string, slotId: string, userId: string): Promise<AppointmentDTO> {
    const result = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM appointments WHERE id = ${id} AND user_id = ${userId} FOR UPDATE`;
      if (!locked.length) throw new NotFoundError('Appointment not found');
      const current = await tx.appointment.findUniqueOrThrow({ where: { id }, include: { slot: true } });
      if (current.status !== 'BOOKED' || current.slot.startsAt <= new Date()) throw new ConflictError('Only upcoming appointments can be rescheduled');
      if (current.slotId === slotId) throw new ConflictError('Choose a different slot');
      const targetLock = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM appointment_slots WHERE id = ${slotId} FOR UPDATE`;
      if (!targetLock.length) throw new NotFoundError('Slot not found');
      const slot = await tx.appointmentSlot.findUniqueOrThrow({ where: { id: slotId }, include: { service: true } });
      if (slot.serviceId !== current.slot.serviceId || !slot.isActive || !slot.service.isActive || slot.startsAt <= new Date()) throw new ConflictError('Slot is not available for this service');
      const existing = await tx.appointment.findFirst({ where: { slotId, userId, status: { in: ['BOOKED', 'CHECKED_IN'] } } });
      if (existing) throw new ConflictError('You already booked this slot');
      const count = await tx.appointment.count({ where: { slotId, status: { in: ['BOOKED', 'CHECKED_IN'] } } });
      if (count >= slot.capacity) throw new ConflictError('Slot is full');
      const updated = await tx.appointment.update({ where: { id }, data: { slotId } });
      await cancelReminders(tx, id);
      await scheduleAppointmentEmail(tx, userId, id, slot, 'APPOINTMENT_RESCHEDULED');
      return { id, slotId, status: updated.status, ticketId: updated.ticketId, startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(), serviceName: slot.service.name, serviceId: slot.serviceId } as AppointmentDTO;
    }, { maxWait: 25000, timeout: 45000 });
    void notificationDeliveryService.processDueJobs();
    return result;
  }

  async updateSlot(id: string, input: { capacity?: number; isActive?: boolean }): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM appointment_slots WHERE id = ${id} FOR UPDATE`;
      if (!locked.length) throw new NotFoundError('Slot not found');
      const slot = await tx.appointmentSlot.findUniqueOrThrow({ where: { id } });
      if (slot.startsAt <= new Date()) throw new ConflictError('Only future slots can be changed');
      const booked = await tx.appointment.count({ where: { slotId: id, status: { in: ['BOOKED', 'CHECKED_IN'] } } });
      if (input.capacity !== undefined && input.capacity < booked) throw new ConflictError('Capacity cannot be lower than existing bookings');
      await tx.appointmentSlot.update({ where: { id }, data: input });
    });
  }

  async listForStaff(slotId: string): Promise<Array<{ id: string; status: string; createdAt: string }>> {
    const rows = await prisma.appointment.findMany({ where: { slotId }, orderBy: { createdAt: 'asc' }, select: { id: true, status: true, createdAt: true } });
    return rows.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() }));
  }

  async markExpiredNoShows(now = new Date(), appointmentId?: string): Promise<number> {
    const result = await prisma.appointment.updateMany({ where: { ...(appointmentId ? { id: appointmentId } : {}), status: 'BOOKED', slot: { endsAt: { lt: new Date(now.getTime() - 15 * 60_000) } } }, data: { status: 'NO_SHOW' } });
    return result.count;
  }

  async checkIn(id: string, userId: string) {
    const appointment = await prisma.appointment.findFirst({ where: { id, userId }, include: { slot: true } });
    if (!appointment) throw new NotFoundError('Appointment not found');
    return queueService.issueTicket({ serviceId: appointment.slot.serviceId }, userId, id);
  }
}

export const appointmentService = new AppointmentService();
