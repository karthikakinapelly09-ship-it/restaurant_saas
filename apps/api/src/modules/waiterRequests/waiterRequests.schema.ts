import { WaiterRequestStatus } from '@restaurant-saas/shared';
import { z } from 'zod';
import { QR_TOKEN_REGEX } from '../../utils/validation.js';

export const waiterRequestIdParamsSchema = z.object({
  requestId: z.string().uuid('Invalid waiter request ID'),
});

export const listWaiterRequestsQuerySchema = z.object({
  status: z.nativeEnum(WaiterRequestStatus).optional(),
  activeOnly: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  restaurantId: z.string().uuid('Invalid restaurantId').optional(),
});

export const publicWaiterRequestParamsSchema = z.object({
  qrToken: z.string().trim().regex(QR_TOKEN_REGEX, 'Invalid QR token'),
});

export const publicCreateWaiterRequestBodySchema = z.object({}).strict().default({});

export const publicWaiterRequestQuerySchema = z.object({
  requestId: z.string().uuid('Invalid waiter request ID').optional(),
});

export type ListWaiterRequestsQueryInput = z.infer<typeof listWaiterRequestsQuerySchema>;
export type PublicWaiterRequestQueryInput = z.infer<typeof publicWaiterRequestQuerySchema>;
