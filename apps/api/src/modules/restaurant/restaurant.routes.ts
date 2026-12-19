import { StaffRole } from '@restaurant-saas/shared';
import { Router } from 'express';
import { authenticateStaff, requireRestaurantScope, requireRoles } from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  getRestaurantHandler,
  getRestaurantSettingsHandler,
  updateRestaurantHandler,
  updateRestaurantSettingsHandler,
} from './restaurant.controller.js';
import {
  updateRestaurantBodySchema,
  updateRestaurantSettingsBodySchema,
} from './restaurant.schema.js';

export const restaurantRouter = Router();

restaurantRouter.use(authenticateStaff);
restaurantRouter.use(
  requireRestaurantScope({ bodyField: 'restaurantId', queryField: 'restaurantId' }),
);

restaurantRouter.get('/', asyncHandler(getRestaurantHandler));
restaurantRouter.patch(
  '/',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ body: updateRestaurantBodySchema }),
  asyncHandler(updateRestaurantHandler),
);

restaurantRouter.get('/settings', asyncHandler(getRestaurantSettingsHandler));
restaurantRouter.patch(
  '/settings',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ body: updateRestaurantSettingsBodySchema }),
  asyncHandler(updateRestaurantSettingsHandler),
);
