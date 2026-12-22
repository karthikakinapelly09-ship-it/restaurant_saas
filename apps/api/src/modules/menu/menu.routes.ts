import { StaffRole } from '@restaurant-saas/shared';
import { Router } from 'express';
import { authenticateStaff, requireRestaurantScope, requireRoles } from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  createCategoryHandler,
  createItemHandler,
  deleteCategoryHandler,
  deleteItemHandler,
  getItemHandler,
  listCategoriesHandler,
  listItemsHandler,
  updateCategoryHandler,
  updateItemAvailabilityHandler,
  updateItemHandler,
  uploadMenuImageHandler,
} from './menu.controller.js';
import {
  categoryIdParamsSchema,
  createCategoryBodySchema,
  createItemBodySchema,
  itemIdParamsSchema,
  listCategoriesQuerySchema,
  listItemsQuerySchema,
  updateCategoryBodySchema,
  updateItemAvailabilityBodySchema,
  updateItemBodySchema,
  uploadMenuImageBodySchema,
} from './menu.schema.js';

export const menuRouter = Router();

menuRouter.use(authenticateStaff);
menuRouter.use(requireRestaurantScope({ bodyField: 'restaurantId', queryField: 'restaurantId' }));

menuRouter.get(
  '/categories',
  validateRequest({ query: listCategoriesQuerySchema }),
  asyncHandler(listCategoriesHandler),
);
menuRouter.post(
  '/categories',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ body: createCategoryBodySchema }),
  asyncHandler(createCategoryHandler),
);
menuRouter.patch(
  '/categories/:categoryId',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ params: categoryIdParamsSchema, body: updateCategoryBodySchema }),
  asyncHandler(updateCategoryHandler),
);
menuRouter.delete(
  '/categories/:categoryId',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ params: categoryIdParamsSchema }),
  asyncHandler(deleteCategoryHandler),
);

menuRouter.post(
  '/images/upload',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ body: uploadMenuImageBodySchema }),
  asyncHandler(uploadMenuImageHandler),
);

menuRouter.get(
  '/items',
  validateRequest({ query: listItemsQuerySchema }),
  asyncHandler(listItemsHandler),
);
menuRouter.get(
  '/items/:itemId',
  validateRequest({ params: itemIdParamsSchema }),
  asyncHandler(getItemHandler),
);
menuRouter.post(
  '/items',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ body: createItemBodySchema }),
  asyncHandler(createItemHandler),
);
menuRouter.patch(
  '/items/:itemId',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ params: itemIdParamsSchema, body: updateItemBodySchema }),
  asyncHandler(updateItemHandler),
);
menuRouter.patch(
  '/items/:itemId/availability',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.KITCHEN),
  validateRequest({ params: itemIdParamsSchema, body: updateItemAvailabilityBodySchema }),
  asyncHandler(updateItemAvailabilityHandler),
);
menuRouter.delete(
  '/items/:itemId',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ params: itemIdParamsSchema }),
  asyncHandler(deleteItemHandler),
);
