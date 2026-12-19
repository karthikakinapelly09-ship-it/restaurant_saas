import { type RequestHandler, Router } from 'express';
import { authenticateStaff } from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { loginHandler, meHandler } from './auth.controller.js';
import { loginBodySchema } from './auth.schema.js';

export function createAuthRouter(loginLimiter?: RequestHandler): Router {
  const router = Router();
  const loginMiddlewares: RequestHandler[] = [
    ...(loginLimiter ? [loginLimiter] : []),
    validateRequest({ body: loginBodySchema }),
    asyncHandler(loginHandler),
  ];

  router.post('/login', ...loginMiddlewares);
  router.get('/me', authenticateStaff, asyncHandler(meHandler));
  return router;
}

export const authRouter = createAuthRouter();
