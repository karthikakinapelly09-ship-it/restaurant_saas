import { z } from 'zod';

export const loginBodySchema = z.object({
  restaurantSlug: z.string().trim().min(1).max(120).optional(),
  email: z
    .string()
    .trim()
    .email('Valid email is required')
    .transform((value) => value.toLowerCase()),
  password: z.string().min(1, 'Password is required').max(200),
});

export type LoginBodyInput = z.infer<typeof loginBodySchema>;
