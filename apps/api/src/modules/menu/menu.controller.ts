import type { ApiSuccessResponse, MenuCategoryDto, MenuItemDto } from '@restaurant-saas/shared';
import type { Request, Response } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import type {
  CreateCategoryBodyInput,
  CreateItemBodyInput,
  UpdateCategoryBodyInput,
  UpdateItemBodyInput,
  UploadMenuImageBodyInput,
} from './menu.schema.js';
import { saveRestaurantMenuImage } from './menuImageStorage.js';
import {
  createMenuCategory,
  createMenuItem,
  deleteMenuCategory,
  deleteMenuItem,
  getMenuItemById,
  listMenuCategories,
  listMenuItems,
  updateMenuCategory,
  updateMenuItem,
  updateMenuItemAvailability,
} from './menu.service.js';

export async function listCategoriesHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const includeInactive = req.query.includeInactive as unknown as boolean | undefined;
  const data = await listMenuCategories(restaurantId, Boolean(includeInactive));
  const payload: ApiSuccessResponse<MenuCategoryDto[]> = { success: true, data };
  res.status(200).json(payload);
}

export async function createCategoryHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const data = await createMenuCategory(restaurantId, req.body as CreateCategoryBodyInput);
  const payload: ApiSuccessResponse<MenuCategoryDto> = { success: true, data };
  res.status(201).json(payload);
}

export async function updateCategoryHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const categoryId = req.params.categoryId as string;
  const data = await updateMenuCategory(
    restaurantId,
    categoryId,
    req.body as UpdateCategoryBodyInput,
  );
  const payload: ApiSuccessResponse<MenuCategoryDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function deleteCategoryHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const categoryId = req.params.categoryId as string;
  await deleteMenuCategory(restaurantId, categoryId);
  const payload: ApiSuccessResponse<{ deleted: true; id: string }> = {
    success: true,
    data: { deleted: true, id: categoryId },
  };
  res.status(200).json(payload);
}

export async function listItemsHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const categoryId = req.query.categoryId as string | undefined;
  const availableOnly = req.query.availableOnly as unknown as boolean | undefined;
  const data = await listMenuItems(restaurantId, {
    ...(categoryId ? { categoryId } : {}),
    ...(availableOnly !== undefined ? { availableOnly } : {}),
  });
  const payload: ApiSuccessResponse<MenuItemDto[]> = { success: true, data };
  res.status(200).json(payload);
}

export async function getItemHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const itemId = req.params.itemId as string;
  const data = await getMenuItemById(restaurantId, itemId);
  const payload: ApiSuccessResponse<MenuItemDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function createItemHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const data = await createMenuItem(restaurantId, req.body as CreateItemBodyInput);
  const payload: ApiSuccessResponse<MenuItemDto> = { success: true, data };
  res.status(201).json(payload);
}

export async function updateItemHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const itemId = req.params.itemId as string;
  const data = await updateMenuItem(restaurantId, itemId, req.body as UpdateItemBodyInput);
  const payload: ApiSuccessResponse<MenuItemDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function updateItemAvailabilityHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const itemId = req.params.itemId as string;
  const { isAvailable } = req.body as { isAvailable: boolean };
  const data = await updateMenuItemAvailability(restaurantId, itemId, isAvailable);
  const payload: ApiSuccessResponse<MenuItemDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function uploadMenuImageHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const body = req.body as UploadMenuImageBodyInput;
  const saved = await saveRestaurantMenuImage({
    restaurantId,
    fileName: body.fileName,
    mimeType: body.mimeType,
    dataBase64: body.dataBase64,
  });

  const host = req.get('host');
  const imageUrl = host ? `${req.protocol}://${host}${saved.relativePath}` : saved.relativePath;

  const payload: ApiSuccessResponse<{
    imageUrl: string;
    relativePath: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  }> = {
    success: true,
    data: {
      imageUrl,
      relativePath: saved.relativePath,
      fileName: saved.fileName,
      mimeType: saved.mimeType,
      sizeBytes: saved.sizeBytes,
    },
  };
  res.status(201).json(payload);
}

export async function deleteItemHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const itemId = req.params.itemId as string;
  await deleteMenuItem(restaurantId, itemId);
  const payload: ApiSuccessResponse<{ deleted: true; id: string }> = {
    success: true,
    data: { deleted: true, id: itemId },
  };
  res.status(200).json(payload);
}
