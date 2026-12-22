import { z } from 'zod';
import { nullableHttpUrlSchema, nullableTrimmedString } from '../../utils/validation.js';

const priceSchema = z.union([z.number(), z.string().trim().min(1)]).transform((val, ctx) => {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < 0 || num > 999999.99) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Price must be a valid non-negative amount',
    });
    return z.NEVER;
  }
  return num.toFixed(2);
});

const booleanQuerySchema = z
  .enum(['true', 'false'])
  .optional()
  .transform((val) => val === 'true');

export const categoryIdParamsSchema = z.object({
  categoryId: z.string().uuid('Invalid categoryId'),
});

export const itemIdParamsSchema = z.object({
  itemId: z.string().uuid('Invalid itemId'),
});

export const listCategoriesQuerySchema = z.object({
  includeInactive: booleanQuerySchema,
});

export const createCategoryBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: nullableTrimmedString(1, 500),
  displayOrder: z.number().int().min(0).max(10000).optional(),
  isActive: z.boolean().optional(),
});

export const updateCategoryBodySchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    description: nullableTrimmedString(1, 500),
    displayOrder: z.number().int().min(0).max(10000).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a category',
  });

export const listItemsQuerySchema = z.object({
  categoryId: z.string().uuid('Invalid categoryId').optional(),
  availableOnly: booleanQuerySchema,
});

export const createItemBodySchema = z.object({
  categoryId: z.string().uuid('Invalid categoryId'),
  name: z.string().trim().min(1).max(140),
  description: nullableTrimmedString(1, 1000),
  price: priceSchema,
  imageUrl: nullableHttpUrlSchema(500),
  isAvailable: z.boolean().optional(),
  isVegetarian: z.boolean().optional(),
  preparationTimeMinutes: z.number().int().min(0).max(600).nullable().optional(),
});

export const updateItemBodySchema = z
  .object({
    categoryId: z.string().uuid('Invalid categoryId').optional(),
    name: z.string().trim().min(1).max(140).optional(),
    description: nullableTrimmedString(1, 1000),
    price: priceSchema.optional(),
    imageUrl: nullableHttpUrlSchema(500),
    isAvailable: z.boolean().optional(),
    isVegetarian: z.boolean().optional(),
    preparationTimeMinutes: z.number().int().min(0).max(600).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a menu item',
  });

export const updateItemAvailabilityBodySchema = z.object({
  isAvailable: z.boolean(),
});

export const uploadMenuImageBodySchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  mimeType: z.enum(['image/webp', 'image/jpeg', 'image/png']),
  dataBase64: z.string().min(16).max(3_200_000),
});

export type CreateCategoryBodyInput = z.infer<typeof createCategoryBodySchema>;
export type UpdateCategoryBodyInput = z.infer<typeof updateCategoryBodySchema>;
export type CreateItemBodyInput = z.infer<typeof createItemBodySchema>;
export type UpdateItemBodyInput = z.infer<typeof updateItemBodySchema>;
export type UploadMenuImageBodyInput = z.infer<typeof uploadMenuImageBodySchema>;
