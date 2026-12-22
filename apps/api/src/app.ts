import { API_ROUTES } from '@restaurant-saas/shared';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { requestLogger } from './middleware/requestLogger.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { menuRouter } from './modules/menu/menu.routes.js';
import { UPLOADS_ROOT_DIR } from './modules/menu/menuImageStorage.js';
import { ordersRouter } from './modules/orders/orders.routes.js';
import { createPublicRouter } from './modules/public/public.routes.js';
import { restaurantRouter } from './modules/restaurant/restaurant.routes.js';
import { tablesRouter } from './modules/tables/tables.routes.js';
import { waiterRequestsRouter } from './modules/waiterRequests/waiterRequests.routes.js';

export interface CreateAppOptions {
  rateLimits?: {
    loginWindowMs?: number;
    loginMax?: number;
    publicOrderWindowMs?: number;
    publicOrderMax?: number;
    publicReadWindowMs?: number;
    publicReadMax?: number;
  };
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  if (env.isProduction) {
    app.set('trust proxy', 1);
  }

  const loginLimiter = createRateLimiter({
    windowMs: options.rateLimits?.loginWindowMs ?? 15 * 60 * 1000,
    max: options.rateLimits?.loginMax ?? (env.isTest ? 200 : 20),
    message: 'Too many login attempts. Please try again later.',
  });

  const publicOrderLimiter = createRateLimiter({
    windowMs: options.rateLimits?.publicOrderWindowMs ?? 5 * 60 * 1000,
    max: options.rateLimits?.publicOrderMax ?? (env.isTest ? 200 : 30),
    message: 'Too many order submissions. Please wait a moment before retrying.',
  });

  const publicReadLimiter = createRateLimiter({
    windowMs: options.rateLimits?.publicReadWindowMs ?? 5 * 60 * 1000,
    max: options.rateLimits?.publicReadMax ?? (env.isTest ? 500 : 120),
    message: 'Too many menu or order requests. Please wait a moment before retrying.',
  });

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'x-order-token'],
    }),
  );
  app.post(`${API_ROUTES.MENU}/images/upload`, express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '256kb' }));
  app.use(requestLogger);

  app.use(
    '/uploads',
    express.static(UPLOADS_ROOT_DIR, {
      dotfiles: 'deny',
      maxAge: '1d',
      setHeaders: (res) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    }),
  );

  app.use(API_ROUTES.HEALTH, healthRouter);
  app.use(API_ROUTES.AUTH, createAuthRouter(loginLimiter));
  app.use(API_ROUTES.RESTAURANT, restaurantRouter);
  app.use(API_ROUTES.MENU, menuRouter);
  app.use(API_ROUTES.TABLES, tablesRouter);
  app.use(API_ROUTES.ORDERS, ordersRouter);
  app.use(API_ROUTES.WAITER_REQUESTS, waiterRequestsRouter);
  app.use(API_ROUTES.PUBLIC, createPublicRouter(publicOrderLimiter, publicReadLimiter));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
