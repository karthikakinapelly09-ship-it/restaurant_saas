import { StaffRole } from '@restaurant-saas/shared';
import { Router } from 'express';
import { authenticateStaff, requireRestaurantScope, requireRoles } from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  createTableHandler,
  deleteTableHandler,
  getTableByQrHandler,
  listTablesHandler,
  regenerateTableQrHandler,
  updateTableHandler,
} from './tables.controller.js';
import {
  createTableBodySchema,
  listTablesQuerySchema,
  qrTokenParamsSchema,
  tableIdParamsSchema,
  updateTableBodySchema,
} from './tables.schema.js';

export const tablesRouter = Router();

tablesRouter.use(authenticateStaff);
tablesRouter.use(requireRestaurantScope({ bodyField: 'restaurantId', queryField: 'restaurantId' }));

tablesRouter.get(
  '/',
  validateRequest({ query: listTablesQuerySchema }),
  asyncHandler(listTablesHandler),
);
tablesRouter.get(
  '/qr/:qrToken',
  validateRequest({ params: qrTokenParamsSchema }),
  asyncHandler(getTableByQrHandler),
);
tablesRouter.post(
  '/',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ body: createTableBodySchema }),
  asyncHandler(createTableHandler),
);
tablesRouter.patch(
  '/:tableId',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ params: tableIdParamsSchema, body: updateTableBodySchema }),
  asyncHandler(updateTableHandler),
);
tablesRouter.post(
  '/:tableId/regenerate-qr',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ params: tableIdParamsSchema }),
  asyncHandler(regenerateTableQrHandler),
);
tablesRouter.delete(
  '/:tableId',
  requireRoles(StaffRole.OWNER, StaffRole.ADMIN),
  validateRequest({ params: tableIdParamsSchema }),
  asyncHandler(deleteTableHandler),
);
