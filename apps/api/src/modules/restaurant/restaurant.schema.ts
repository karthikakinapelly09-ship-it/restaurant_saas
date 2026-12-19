import { z } from 'zod';
import {
  emptyStringToNull,
  nullableHttpUrlSchema,
  nullableTrimmedString,
} from '../../utils/validation.js';

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,48}$/;

const nullableUpiIdSchema = z.preprocess(
  emptyStringToNull,
  z
    .string()
    .max(120)
    .regex(UPI_VPA_REGEX, 'UPI ID must be a valid handle such as merchant@upi')
    .nullable()
    .optional(),
);

const nullableEmailSchema = z.preprocess(
  emptyStringToNull,
  z.string().email().max(255).nullable().optional(),
);

const percentageSchema = z.union([z.number(), z.string().trim().min(1)]).transform((val, ctx) => {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Percentage must be a valid number between 0 and 100',
    });
    return z.NEVER;
  }
  return num.toFixed(2);
});

export const updateRestaurantBodySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: nullableTrimmedString(1, 1000),
    logoUrl: nullableHttpUrlSchema(500),
    address: nullableTrimmedString(1, 500),
    phone: nullableTrimmedString(5, 30),
    email: nullableEmailSchema,
    currency: z
      .string()
      .trim()
      .min(3)
      .max(10)
      .transform((val) => val.toUpperCase())
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update restaurant details',
  });

export const updateRestaurantSettingsBodySchema = z
  .object({
    allowPayAtCounter: z.boolean().optional(),
    allowCashAtTable: z.boolean().optional(),
    allowUpi: z.boolean().optional(),
    upiId: nullableUpiIdSchema,
    upiPayeeName: nullableTrimmedString(2, 120),
    taxEnabled: z.boolean().optional(),
    taxPercentage: percentageSchema.nullable().optional(),
    serviceChargeEnabled: z.boolean().optional(),
    serviceChargePercentage: percentageSchema.nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one setting field must be provided',
  });

export type UpdateRestaurantBodyInput = z.infer<typeof updateRestaurantBodySchema>;
export type UpdateRestaurantSettingsBodyInput = z.infer<typeof updateRestaurantSettingsBodySchema>;
