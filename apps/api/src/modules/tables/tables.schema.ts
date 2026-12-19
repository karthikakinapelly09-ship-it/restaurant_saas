import { z } from 'zod';
import { QR_TOKEN_REGEX } from '../../utils/validation.js';

export const tableIdParamsSchema = z.object({
  tableId: z.string().uuid('Invalid tableId'),
});

export const qrTokenParamsSchema = z.object({
  qrToken: z.string().trim().regex(QR_TOKEN_REGEX, 'Invalid QR token'),
});

export const listTablesQuerySchema = z.object({
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
});

export const createTableBodySchema = z.object({
  tableNumber: z.string().trim().min(1).max(30),
  capacity: z.number().int().min(1).max(100),
  isActive: z.boolean().optional(),
});

export const updateTableBodySchema = z
  .object({
    tableNumber: z.string().trim().min(1).max(30).optional(),
    capacity: z.number().int().min(1).max(100).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a table',
  });

export type CreateTableBodyInput = z.infer<typeof createTableBodySchema>;
export type UpdateTableBodyInput = z.infer<typeof updateTableBodySchema>;
