import { OrderStatus, PaymentMethod, PaymentStatus } from '@restaurant-saas/shared';
import { z } from 'zod';
import { nullableTrimmedString, QR_TOKEN_REGEX } from '../../utils/validation.js';

export const orderIdParamsSchema = z.object({
  orderId: z.string().uuid('Invalid orderId'),
});

export const qrOrderParamsSchema = z.object({
  qrToken: z.string().trim().regex(QR_TOKEN_REGEX, 'Invalid QR token'),
  orderId: z.string().uuid('Invalid orderId'),
});

const orderItemInputSchema = z.object({
  menuItemId: z.string().uuid('Invalid menuItemId'),
  quantity: z.number().int().min(1, 'Quantity must be at least 1').max(100),
  specialInstructions: nullableTrimmedString(1, 500),
});

export const createPublicOrderBodySchema = z.object({
  paymentMethod: z.nativeEnum(PaymentMethod),
  items: z.array(orderItemInputSchema).min(1, 'Order must include at least one item').max(100),
  specialInstructions: nullableTrimmedString(1, 1000),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export const createStaffOrderBodySchema = createPublicOrderBodySchema.extend({
  tableId: z.string().uuid('Invalid tableId'),
});

export const listOrdersQuerySchema = z.object({
  orderStatus: z.nativeEnum(OrderStatus).optional(),
  paymentStatus: z.nativeEnum(PaymentStatus).optional(),
  tableId: z.string().uuid('Invalid tableId').optional(),
  sort: z.enum(['asc', 'desc']).optional().default('desc'),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export const updateOrderStatusBodySchema = z.object({
  orderStatus: z.nativeEnum(OrderStatus),
});

export const updateOrderPaymentBodySchema = z.object({
  status: z.nativeEnum(PaymentStatus),
  transactionReference: nullableTrimmedString(1, 160),
  refundReference: nullableTrimmedString(1, 160),
  refundReason: nullableTrimmedString(1, 500),
  note: nullableTrimmedString(1, 500),
});

export type CreatePublicOrderBodyInput = z.infer<typeof createPublicOrderBodySchema>;
export type CreateStaffOrderBodyInput = z.infer<typeof createStaffOrderBodySchema>;
export type ListOrdersQueryInput = z.infer<typeof listOrdersQuerySchema>;
export type UpdateOrderStatusBodyInput = z.infer<typeof updateOrderStatusBodySchema>;
export type UpdateOrderPaymentBodyInput = z.infer<typeof updateOrderPaymentBodySchema>;
