import { AppointmentDTO, AppointmentSlotDTO, CreateAppointmentSlotInput, NotificationChannel, NotificationEventType, NotificationJobStatus } from '@gatimaan/shared';
import { prisma } from '../db/client.js';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/appErrors.js';
import { notificationDeliveryService } from './notificationDeliveryService.js';
import { queueService } from './queueService.js';
import { isDeliverableEmail } from './notifications/piiMask.js';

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
      return { id: slot.id, serviceId: slot.serviceId, startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(), capacity: slot.capacity, available: slot.capacity };
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') throw new ConflictError('A slot already exists at this time');
      throw err;
    }
  }

  async listSlots(serviceId: string): Promise<AppointmentSlotDTO[]> {
    const rows = await prisma.appointmentSlot.findMany({ where: { serviceId, startsAt: { gt: new Date() }, service: { isActive: true } }, orderBy: { startsAt: 'asc' }, take: 100,
      include: { _count: { select: { appointments: { where: { status: { in: ['BOOKED', 'CHECKED_IN'] } } } } } } });
    return rows.map((slot) => ({ id: slot.id, serviceId: slot.serviceId, startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(), capacity: slot.capacity, available: Math.max(0, slot.capacity - slot._count.appointments) }));
  }

  async book(slotId: string, userId: string): Promise<AppointmentDTO> {
    const result = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM appointment_slots WHERE id = ${slotId} FOR UPDATE`;
      if (!locked.length) throw new NotFoundError('Slot not found');
      const slot = await tx.appointmentSlot.findUniqueOrThrow({ where: { id: slotId }, include: { service: true } });
      if (!slot.service.isActive || slot.startsAt <= new Date()) throw new ConflictError('Slot is no longer available');
      const exists = await tx.appointment.findFirst({ where: { slotId, userId, status: { in: ['BOOKED', 'CHECKED_IN'] } } });
      if (exists) throw new ConflictError('You already booked this slot');
      const count = await tx.appointment.count({ where: { slotId, status: { in: ['BOOKED', 'CHECKED_IN'] } } });
      if (count >= slot.capacity) throw new ConflictError('Slot is full');
      const appointment = await tx.appointment.create({ data: { slotId, userId } });
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      const email = isDeliverableEmail(user.email) ? user.email : null;
      const date = slot.startsAt.toISOString();
      await tx.notificationJob.create({ data: { userId, eventType: NotificationEventType.APPOINTMENT_BOOKED,
        channel: NotificationChannel.EMAIL, recipient: email, subject: `GATIMAAN appointment confirmed — ${slot.service.name}`,
        message: `Your appointment for ${slot.service.name} is confirmed.\nStart time (UTC): ${date}\nPlease check in from 15 minutes before until 15 minutes after the slot ends.`,
        idempotencyKey: `appointment:${appointment.id}:booked:email`, status: email ? NotificationJobStatus.PENDING : NotificationJobStatus.FAILED,
        lastError: email ? null : 'Missing citizen email address' } });
      return { id: appointment.id, slotId, status: appointment.status, ticketId: appointment.ticketId, startsAt: date, endsAt: slot.endsAt.toISOString(), serviceName: slot.service.name } as AppointmentDTO;
    }, { maxWait: 25000, timeout: 45000 });
    void notificationDeliveryService.processDueJobs();
    return result;
  }

  async listMine(userId: string): Promise<AppointmentDTO[]> {
    const rows = await prisma.appointment.findMany({ where: { userId }, include: { slot: { include: { service: true } } }, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((a) => ({ id: a.id, slotId: a.slotId, status: a.status, ticketId: a.ticketId, startsAt: a.slot.startsAt.toISOString(), endsAt: a.slot.endsAt.toISOString(), serviceName: a.slot.service.name }));
  }

  async cancel(id: string, userId: string): Promise<void> {
    const result = await prisma.appointment.updateMany({ where: { id, userId, status: 'BOOKED' }, data: { status: 'CANCELLED' } });
    if (!result.count) throw new ConflictError('Appointment not found or cannot be cancelled');
  }

  async checkIn(id: string, userId: string) {
    const appointment = await prisma.appointment.findFirst({ where: { id, userId }, include: { slot: true } });
    if (!appointment) throw new NotFoundError('Appointment not found');
    return queueService.issueTicket({ serviceId: appointment.slot.serviceId }, userId, id);
  }
}

export const appointmentService = new AppointmentService();
