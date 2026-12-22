import { StaffRole } from '@restaurant-saas/shared';
import { Router } from 'express';
import { authenticateStaff, requireRestaurantScope, requireRoles } from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  acknowledgeWaiterRequestHandler,
  listWaiterRequestsHandler,
  resolveWaiterRequestHandler,
} from './waiterRequests.controller.js';
import {
  listWaiterRequestsQuerySchema,
  waiterRequestIdParamsSchema,
} from './waiterRequests.schema.js';

export const waiterRequestsRouter = Router();

waiterRequestsRouter.use(authenticateStaff);
waiterRequestsRouter.use(
  requireRestaurantScope({ bodyField: 'restaurantId', queryField: 'restaurantId' }),
);

const AUTHORIZED_WAITER_STAFF = [
  StaffRole.OWNER,
  StaffRole.ADMIN,
  StaffRole.KITCHEN,
  StaffRole.WAITER,
] as const;

waiterRequestsRouter.get(
  '/',
  requireRoles(...AUTHORIZED_WAITER_STAFF),
  validateRequest({ query: listWaiterRequestsQuerySchema }),
  asyncHandler(listWaiterRequestsHandler),
);

waiterRequestsRouter.patch(
  '/:requestId/acknowledge',
  requireRoles(...AUTHORIZED_WAITER_STAFF),
  validateRequest({ params: waiterRequestIdParamsSchema }),
  asyncHandler(acknowledgeWaiterRequestHandler),
);

waiterRequestsRouter.patch(
  '/:requestId/resolve',
  requireRoles(...AUTHORIZED_WAITER_STAFF),
  validateRequest({ params: waiterRequestIdParamsSchema }),
  asyncHandler(resolveWaiterRequestHandler),
);
