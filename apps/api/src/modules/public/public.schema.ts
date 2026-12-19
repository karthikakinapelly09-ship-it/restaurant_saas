import { z } from 'zod';
import { QR_TOKEN_REGEX } from '../../utils/validation.js';

export const publicQrParamsSchema = z.object({
  qrToken: z.string().trim().regex(QR_TOKEN_REGEX, 'Invalid QR token'),
});

export const publicQrQuerySchema = z.object({
  restaurantSlug: z.string().trim().min(1).max(120).optional(),
});
