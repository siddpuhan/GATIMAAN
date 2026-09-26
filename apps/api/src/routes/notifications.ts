import { Router, Request, Response, NextFunction } from 'express';
import { GetNotificationsQuerySchema } from '@gatimaan/shared';
import { requireAuth, syncUserMiddleware } from '../middleware/auth.js';
import { notificationService } from '../services/notificationService.js';
import { BadRequestError } from '../errors/appErrors.js';

export const notificationsRouter = Router();

// Guard for authenticated user access
const authGuard = [requireAuth, syncUserMiddleware];

// GET /api/notifications - List notifications for current authenticated user
notificationsRouter.get(
  '/api/notifications',
  ...authGuard,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        throw new BadRequestError('User context required');
      }

      const queryResult = GetNotificationsQuerySchema.safeParse(req.query);
      const query = queryResult.success ? queryResult.data : { limit: 50, unreadOnly: false };

      const notifications = await notificationService.getUserNotifications(userId, {
        limit: query.limit,
        unreadOnly: query.unreadOnly,
      });

      res.status(200).json(notifications);
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/notifications/:id/read - Mark specific notification as read
notificationsRouter.patch(
  '/api/notifications/:id/read',
  ...authGuard,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        throw new BadRequestError('User context required');
      }

      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const notification = await notificationService.markAsRead(id, userId);

      res.status(200).json(notification);
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/notifications/read-all - Mark all unread notifications for current user as read
notificationsRouter.post(
  '/api/notifications/read-all',
  ...authGuard,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        throw new BadRequestError('User context required');
      }

      const result = await notificationService.markAllAsRead(userId);

      res.status(200).json({
        success: true,
        count: result.count,
      });
    } catch (err) {
      next(err);
    }
  }
);
