import { type RequestHandler, Router } from 'express';
import { validateRequest } from '../../middleware/validateRequest.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { createPublicOrderHandler, getPublicOrderHandler } from '../orders/orders.controller.js';
import { createPublicOrderBodySchema, qrOrderParamsSchema } from '../orders/orders.schema.js';
import {
  createPublicWaiterRequestHandler,
  getPublicWaiterRequestHandler,
} from '../waiterRequests/waiterRequests.controller.js';
import {
  publicCreateWaiterRequestBodySchema,
  publicWaiterRequestParamsSchema,
  publicWaiterRequestQuerySchema,
} from '../waiterRequests/waiterRequests.schema.js';
import { getPublicMenuByQrHandler } from './public.controller.js';
import { publicQrParamsSchema, publicQrQuerySchema } from './public.schema.js';

export function createPublicRouter(
  publicOrderLimiter?: RequestHandler,
  publicReadLimiter?: RequestHandler,
): Router {
  const router = Router();

  const readMenuMiddlewares: RequestHandler[] = [
    ...(publicReadLimiter ? [publicReadLimiter] : []),
    validateRequest({ params: publicQrParamsSchema, query: publicQrQuerySchema }),
    asyncHandler(getPublicMenuByQrHandler),
  ];

  router.get('/qr/:qrToken', ...readMenuMiddlewares);

  const createOrderMiddlewares: RequestHandler[] = [
    ...(publicOrderLimiter ? [publicOrderLimiter] : []),
    validateRequest({ params: publicQrParamsSchema, body: createPublicOrderBodySchema }),
    asyncHandler(createPublicOrderHandler),
  ];

  router.post('/qr/:qrToken/orders', ...createOrderMiddlewares);

  const readOrderMiddlewares: RequestHandler[] = [
    ...(publicReadLimiter ? [publicReadLimiter] : []),
    validateRequest({ params: qrOrderParamsSchema }),
    asyncHandler(getPublicOrderHandler),
  ];

  router.get('/qr/:qrToken/orders/:orderId', ...readOrderMiddlewares);

  const createWaiterRequestMiddlewares: RequestHandler[] = [
    ...(publicOrderLimiter ? [publicOrderLimiter] : []),
    validateRequest({
      params: publicWaiterRequestParamsSchema,
      body: publicCreateWaiterRequestBodySchema,
    }),
    asyncHandler(createPublicWaiterRequestHandler),
  ];

  router.post('/qr/:qrToken/waiter-requests', ...createWaiterRequestMiddlewares);

  const readWaiterRequestMiddlewares: RequestHandler[] = [
    ...(publicReadLimiter ? [publicReadLimiter] : []),
    validateRequest({
      params: publicWaiterRequestParamsSchema,
      query: publicWaiterRequestQuerySchema,
    }),
    asyncHandler(getPublicWaiterRequestHandler),
  ];

  router.get('/qr/:qrToken/waiter-requests/active', ...readWaiterRequestMiddlewares);

  return router;
}

export const publicRouter = createPublicRouter();
