import { Server as HttpServer } from 'node:http';
import { Server, Socket } from 'socket.io';
import { verifyToken } from '@clerk/backend';
import {
  REALTIME_EVENTS,
  REALTIME_TOPICS,
  TicketSubscriptionInput,
  QueueSubscriptionInput,
  UserSubscriptionInput,
  SubscriptionAck,
  UserRole,
} from '@gatimaan/shared';
import { config } from '../config/env.js';
import { prisma } from '../db/client.js';
import { extractRoleFromAuth } from '../middleware/auth.js';
import { eventBus } from '../events/eventBus.js';
import { initNotificationSubscribers } from '../events/notificationSubscriber.js';

let ioInstance: Server | null = null;

type SocketIdentity = { clerkUserId: string; role: UserRole };

async function verifySocketIdentity(token: string): Promise<SocketIdentity> {
  if (!config.clerkSecretKey) throw new Error('Clerk is not configured');
  const claims = await verifyToken(token, { secretKey: config.clerkSecretKey });
  return {
    clerkUserId: claims.sub,
    role: extractRoleFromAuth({ userId: claims.sub, sessionClaims: claims as Record<string, unknown> }),
  };
}

export function initSocketServer(
  httpServer: HttpServer,
  authenticate: (token: string) => Promise<SocketIdentity> = verifySocketIdentity
): Server {
  if (ioInstance) {
    return ioInstance;
  }

  const configuredOrigins = config.corsOrigin.includes(',')
    ? config.corsOrigin.split(',').map((o) => o.trim()).filter(Boolean)
    : [config.corsOrigin];

  const allowedOrigins = [
    ...new Set([
      ...configuredOrigins,
      'http://localhost:5173',
      'http://localhost:3000',
      'http://localhost:4173',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:3000',
      'http://127.0.0.1:4173',
    ]),
  ];

  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (
          config.nodeEnv !== 'production' ||
          allowedOrigins.includes(origin) ||
          origin.startsWith('http://localhost:') ||
          origin.startsWith('http://127.0.0.1:')
        ) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(); // Public queue and service catalog subscriptions remain available.
    try {
      socket.data.identity = await authenticate(token);
      next();
    } catch {
      next(new Error('Invalid session token'));
    }
  });

  ioInstance = io;

  // Handle client connections and room subscriptions
  io.on('connection', (socket: Socket) => {
    // Ticket Subscription
    socket.on(
      REALTIME_TOPICS.TICKET_SUBSCRIBE,
      async (data: TicketSubscriptionInput, callback?: (ack: SubscriptionAck) => void) => {
        if (!data || !data.ticketId || typeof data.ticketId !== 'string') {
          if (callback) {
            callback({ success: false, room: '', message: 'Invalid ticketId provided' });
          }
          return;
        }
        const identity = socket.data.identity as SocketIdentity | undefined;
        if (!identity) {
          callback?.({ success: false, room: '', message: 'Authentication required' });
          return;
        }
        try {
          const ticket = await prisma.ticket.findUnique({
            where: { id: data.ticketId },
            select: { user: { select: { clerkUserId: true } } },
          });
          if (!ticket || (identity.role === UserRole.CUSTOMER && ticket.user?.clerkUserId !== identity.clerkUserId)) {
            callback?.({ success: false, room: '', message: 'Ticket access denied' });
            return;
          }
          const room = `ticket:${data.ticketId}`;
          socket.join(room);
          callback?.({ success: true, room });
        } catch {
          callback?.({ success: false, room: '', message: 'Ticket lookup failed' });
        }
      }
    );

    socket.on(
      REALTIME_TOPICS.TICKET_UNSUBSCRIBE,
      (data: TicketSubscriptionInput, callback?: (ack: SubscriptionAck) => void) => {
        if (data?.ticketId) {
          const room = `ticket:${data.ticketId}`;
          socket.leave(room);
          if (callback) {
            callback({ success: true, room });
          }
        }
      }
    );

    // Queue Subscription
    socket.on(
      REALTIME_TOPICS.QUEUE_SUBSCRIBE,
      (data: QueueSubscriptionInput, callback?: (ack: SubscriptionAck) => void) => {
        if (!data || !data.serviceId || typeof data.serviceId !== 'string') {
          if (callback) {
            callback({ success: false, room: '', message: 'Invalid serviceId provided' });
          }
          return;
        }
        const room = `queue:${data.serviceId}`;
        socket.join(room);
        if (callback) {
          callback({ success: true, room });
        }
      }
    );

    socket.on(
      REALTIME_TOPICS.QUEUE_UNSUBSCRIBE,
      (data: QueueSubscriptionInput, callback?: (ack: SubscriptionAck) => void) => {
        if (data?.serviceId) {
          const room = `queue:${data.serviceId}`;
          socket.leave(room);
          if (callback) {
            callback({ success: true, room });
          }
        }
      }
    );

    // Footfall Subscription
    socket.on(
      REALTIME_TOPICS.FOOTFALL_SUBSCRIBE,
      (_data: unknown, callback?: (ack: SubscriptionAck) => void) => {
        if ((socket.data.identity as SocketIdentity | undefined)?.role !== UserRole.ADMIN) {
          callback?.({ success: false, room: '', message: 'Admin access required' });
          return;
        }
        const room = 'footfall';
        socket.join(room);
        if (callback) {
          callback({ success: true, room });
        }
      }
    );

    socket.on(
      REALTIME_TOPICS.FOOTFALL_UNSUBSCRIBE,
      (_data: unknown, callback?: (ack: SubscriptionAck) => void) => {
        const room = 'footfall';
        socket.leave(room);
        if (callback) {
          callback({ success: true, room });
        }
      }
    );

    // Prediction Subscription
    socket.on(
      REALTIME_TOPICS.PREDICTION_SUBSCRIBE,
      (_data: unknown, callback?: (ack: SubscriptionAck) => void) => {
        if ((socket.data.identity as SocketIdentity | undefined)?.role !== UserRole.ADMIN) {
          callback?.({ success: false, room: '', message: 'Admin access required' });
          return;
        }
        const room = 'prediction';
        socket.join(room);
        if (callback) {
          callback({ success: true, room });
        }
      }
    );

    socket.on(
      REALTIME_TOPICS.PREDICTION_UNSUBSCRIBE,
      (_data: unknown, callback?: (ack: SubscriptionAck) => void) => {
        const room = 'prediction';
        socket.leave(room);
        if (callback) {
          callback({ success: true, room });
        }
      }
    );

    // Services Catalog Subscription
    socket.on(
      REALTIME_TOPICS.SERVICES_SUBSCRIBE,
      (_data: unknown, callback?: (ack: SubscriptionAck) => void) => {
        const room = 'services';
        socket.join(room);
        if (callback) {
          callback({ success: true, room });
        }
      }
    );

    // User Notifications Subscription
    socket.on(
      REALTIME_TOPICS.USER_SUBSCRIBE,
      async (data: UserSubscriptionInput, callback?: (ack: SubscriptionAck) => void) => {
        if (!data || !data.userId || typeof data.userId !== 'string') {
          if (callback) {
            callback({ success: false, room: '', message: 'Invalid userId provided' });
          }
          return;
        }
        const identity = socket.data.identity as SocketIdentity | undefined;
        if (!identity || identity.clerkUserId !== data.userId) {
          callback?.({ success: false, room: '', message: 'User access denied' });
          return;
        }
        try {
          const user = await prisma.user.findUnique({ where: { clerkUserId: identity.clerkUserId }, select: { id: true } });
          if (!user) {
            callback?.({ success: false, room: '', message: 'User not found' });
            return;
          }
          const room = `user:${user.id}`;
          socket.join(room);
          callback?.({ success: true, room });
        } catch {
          callback?.({ success: false, room: '', message: 'User lookup failed' });
        }
      }
    );

    socket.on(
      REALTIME_TOPICS.USER_UNSUBSCRIBE,
      async (data: UserSubscriptionInput, callback?: (ack: SubscriptionAck) => void) => {
        if (data?.userId) {
          const identity = socket.data.identity as SocketIdentity | undefined;
          if (!identity || identity.clerkUserId !== data.userId) return;
          try {
            const user = await prisma.user.findUnique({ where: { clerkUserId: identity.clerkUserId }, select: { id: true } });
            if (!user) return;
            const room = `user:${user.id}`;
            socket.leave(room);
            callback?.({ success: true, room });
          } catch {
            callback?.({ success: false, room: '', message: 'User lookup failed' });
          }
        }
      }
    );
  });

  // Initialize in-process eventBus subscribers for notification generation
  initNotificationSubscribers();

  // Wire up EventBus listeners to broadcast to respective rooms
  eventBus.on(REALTIME_EVENTS.TICKET_UPDATED, (payload) => {
    io.to(`ticket:${payload.ticket.id}`).emit(REALTIME_EVENTS.TICKET_UPDATED, payload);
  });

  eventBus.on(REALTIME_EVENTS.QUEUE_UPDATED, (payload) => {
    io.to(`queue:${payload.serviceId}`).emit(REALTIME_EVENTS.QUEUE_UPDATED, payload);
  });

  eventBus.on(REALTIME_EVENTS.FOOTFALL_UPDATED, (payload) => {
    io.to('footfall').emit(REALTIME_EVENTS.FOOTFALL_UPDATED, payload);
  });

  eventBus.on(REALTIME_EVENTS.PREDICTION_UPDATED, (payload) => {
    io.to('prediction').emit(REALTIME_EVENTS.PREDICTION_UPDATED, payload);
  });

  eventBus.on(REALTIME_EVENTS.SERVICE_UPDATED, (payload) => {
    io.to('services').emit(REALTIME_EVENTS.SERVICE_UPDATED, payload);
  });

  eventBus.on(REALTIME_EVENTS.NOTIFICATION_CREATED, (payload) => {
    if (payload.notification.userId) {
      io.to(`user:${payload.notification.userId}`).emit(
        REALTIME_EVENTS.NOTIFICATION_CREATED,
        payload
      );
    }
  });

  return io;
}

export function getSocketServer(): Server | null {
  return ioInstance;
}

export async function closeSocketServer(): Promise<void> {
  if (ioInstance) {
    await new Promise<void>((resolve) => {
      ioInstance!.close(() => {
        resolve();
      });
    });
    ioInstance = null;
  }
}
