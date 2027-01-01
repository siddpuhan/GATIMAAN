import { Router, Request, Response, NextFunction } from 'express';
import { BookAppointmentSchema, CreateAppointmentSlotSchema, UpdateAppointmentSlotSchema, UserRole } from '@gatimaan/shared';
import { requireAuth, requireRole, syncUserMiddleware } from '../middleware/auth.js';
import { appointmentService } from '../services/appointmentService.js';
import { BadRequestError } from '../errors/appErrors.js';

export const appointmentsRouter = Router();
appointmentsRouter.get('/api/appointment-slots', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (typeof req.query.serviceId !== 'string') throw new BadRequestError('serviceId is required');
    res.json(await appointmentService.listSlots(req.query.serviceId));
  } catch (err) { next(err); }
});
appointmentsRouter.post('/api/appointment-slots', requireAuth, requireRole(UserRole.ADMIN), syncUserMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try { res.status(201).json(await appointmentService.createSlot(CreateAppointmentSlotSchema.parse(req.body))); } catch (err) { next(err); }
});
appointmentsRouter.get('/api/admin/appointment-slots', requireAuth, requireRole([UserRole.ADMIN, UserRole.OPERATOR]), syncUserMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try { if (typeof req.query.serviceId !== 'string') throw new BadRequestError('serviceId is required'); res.json(await appointmentService.listSlots(req.query.serviceId, true)); } catch (err) { next(err); }
});
appointmentsRouter.patch('/api/appointment-slots/:id', requireAuth, requireRole(UserRole.ADMIN), syncUserMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try { await appointmentService.updateSlot(String(req.params.id), UpdateAppointmentSlotSchema.parse(req.body)); res.json({ success: true }); } catch (err) { next(err); }
});
appointmentsRouter.get('/api/admin/appointment-slots/:id/appointments', requireAuth, requireRole([UserRole.ADMIN, UserRole.OPERATOR]), syncUserMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try { res.json(await appointmentService.listForStaff(String(req.params.id))); } catch (err) { next(err); }
});
appointmentsRouter.get('/api/appointments', requireAuth, syncUserMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try { if (!req.user) throw new BadRequestError('User required'); res.json(await appointmentService.listMine(req.user.id)); } catch (err) { next(err); }
});
appointmentsRouter.post('/api/appointments', requireAuth, syncUserMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try { if (!req.user) throw new BadRequestError('User required'); res.status(201).json(await appointmentService.book(BookAppointmentSchema.parse(req.body).slotId, req.user.id)); } catch (err) { next(err); }
});
appointmentsRouter.post('/api/appointments/:id/cancel', requireAuth, syncUserMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try { if (!req.user) throw new BadRequestError('User required'); const id = String(req.params.id); await appointmentService.cancel(id, req.user.id); res.json({ success: true }); } catch (err) { next(err); }
});
appointmentsRouter.post('/api/appointments/:id/reschedule', requireAuth, syncUserMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try { if (!req.user) throw new BadRequestError('User required'); res.json(await appointmentService.reschedule(String(req.params.id), BookAppointmentSchema.parse(req.body).slotId, req.user.id)); } catch (err) { next(err); }
});
appointmentsRouter.post('/api/appointments/:id/check-in', requireAuth, syncUserMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try { if (!req.user) throw new BadRequestError('User required'); res.status(201).json(await appointmentService.checkIn(String(req.params.id), req.user.id)); } catch (err) { next(err); }
});
