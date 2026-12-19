import type {
  ApiSuccessResponse,
  RestaurantSettingsDto,
  RestaurantWithSettingsDto,
} from '@restaurant-saas/shared';
import type { Request, Response } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import type {
  UpdateRestaurantBodyInput,
  UpdateRestaurantSettingsBodyInput,
} from './restaurant.schema.js';
import {
  getRestaurantSettings,
  getRestaurantWithSettings,
  updateRestaurantDetails,
  updateRestaurantSettings,
} from './restaurant.service.js';

export async function getRestaurantHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const data = await getRestaurantWithSettings(restaurantId);
  const payload: ApiSuccessResponse<RestaurantWithSettingsDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function updateRestaurantHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const data = await updateRestaurantDetails(restaurantId, req.body as UpdateRestaurantBodyInput);
  const payload: ApiSuccessResponse<RestaurantWithSettingsDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function getRestaurantSettingsHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const data = await getRestaurantSettings(restaurantId);
  const payload: ApiSuccessResponse<RestaurantSettingsDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function updateRestaurantSettingsHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const data = await updateRestaurantSettings(
    restaurantId,
    req.body as UpdateRestaurantSettingsBodyInput,
  );
  const payload: ApiSuccessResponse<RestaurantSettingsDto> = { success: true, data };
  res.status(200).json(payload);
}
