import type { ApiErrorResponse } from '@restaurant-saas/shared';
import type { RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';

export interface RateLimiterConfig {
  windowMs: number;
  max: number;
  message: string;
}

export function createRateLimiter(config: RateLimiterConfig): RequestHandler {
  return rateLimit({
    windowMs: config.windowMs,
    max: config.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      const payload: ApiErrorResponse = {
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: config.message,
        },
      };
      res.status(429).json(payload);
    },
  });
}
