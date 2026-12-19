import { StaffRole } from '@restaurant-saas/shared';
import { Router } from 'express';
import { authenticateStaff, requireRestaurantScope, requireRoles } from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  cancelOrderHandler,
  createStaffOrderHandler,
  getOrderHandler,
  getOrderPaymentAuditHandler,
  listOrdersHandler,
  updateOrderPaymentHandler,
  updateOrderStatusHandler,
} from './orders.controller.js';
import {
  createStaffOrderBodySchema,
  listOrdersQuerySchema,
  orderIdParamsSchema,
  updateOrderPaymentBodySchema,
  updateOrderStatusBodySchema,
} from './orders.schema.js';

export const ordersRouter = Router();

ordersRouter.use(authenticateStaff);
ordersRouter.use(requireRestaurantScope({ bodyField: 'restaurantId', queryField: 'restaurantId' }));

ordersRouter.get(
  '/',
  validateRequest({ query: listOrdersQuerySchema }),
  asyncHandler(listOrdersHandler),
);

ordersRouter.post(
  '/',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.WAITER),
  validateRequest({ body: createStaffOrderBodySchema }),
  asyncHandler(createStaffOrderHandler),
);

ordersRouter.get(
  '/:orderId',
  validateRequest({ params: orderIdParamsSchema }),
  asyncHandler(getOrderHandler),
);

ordersRouter.patch(
  '/:orderId/status',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.KITCHEN, StaffRole.WAITER),
  validateRequest({ params: orderIdParamsSchema, body: updateOrderStatusBodySchema }),
  asyncHandler(updateOrderStatusHandler),
);

ordersRouter.post(
  '/:orderId/cancel',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.WAITER),
  validateRequest({ params: orderIdParamsSchema }),
  asyncHandler(cancelOrderHandler),
);

ordersRouter.patch(
  '/:orderId/payment',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.WAITER),
  validateRequest({ params: orderIdParamsSchema, body: updateOrderPaymentBodySchema }),
  asyncHandler(updateOrderPaymentHandler),
);

ordersRouter.get(
  '/:orderId/payment-audit',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.WAITER),
  validateRequest({ params: orderIdParamsSchema }),
  asyncHandler(getOrderPaymentAuditHandler),
);
