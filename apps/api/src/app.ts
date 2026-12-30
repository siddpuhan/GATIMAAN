import express, { Express } from 'express';
import cors from 'cors';
import { clerkMiddleware } from '@clerk/express';
import { config } from './config/env.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { servicesRouter } from './routes/services.js';
import { countersRouter } from './routes/counters.js';
import { ticketsRouter } from './routes/tickets.js';
import { footfallRouter } from './routes/footfall.js';
import { predictionRouter } from './routes/prediction.js';
import { notificationsRouter } from './routes/notifications.js';
import { appointmentsRouter } from './routes/appointments.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp(): Express {
  const app = express();

  // Dynamic & multi-origin CORS middleware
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

  app.use(
    cors({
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
    })
  );
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Clerk authentication middleware (applied when CLERK_SECRET_KEY is configured)
  if (config.clerkSecretKey) {
    app.use(clerkMiddleware({ secretKey: config.clerkSecretKey }));
  } else {
    // Development/test fallback: ensure req.auth structure is defined as function
    app.use((req, _res, next) => {
      if (!req.auth) {
        req.auth = () => ({ userId: null, sessionId: null, claims: null, sessionClaims: null });
      }
      next();
    });
  }

  // Routes
  app.use('/', healthRouter);
  app.use('/', authRouter);
  app.use('/', servicesRouter);
  app.use('/', countersRouter);
  app.use('/', ticketsRouter);
  app.use('/', footfallRouter);
  app.use('/', predictionRouter);
  app.use('/', notificationsRouter);
  app.use('/', appointmentsRouter);

  // Error handling
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
