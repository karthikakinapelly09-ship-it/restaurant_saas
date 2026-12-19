import {
  API_ROUTES,
  type RestaurantSettingsDto,
  type RestaurantWithSettingsDto,
} from '@restaurant-saas/shared';
import { apiRequest } from './apiClient';

export interface UpdateRestaurantProfilePayload {
  name?: string;
  description?: string | null;
  logoUrl?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  currency?: string;
}

export interface UpdateRestaurantSettingsPayload {
  allowPayAtCounter?: boolean;
  allowCashAtTable?: boolean;
  allowUpi?: boolean;
  upiId?: string | null;
  upiPayeeName?: string | null;
  taxEnabled?: boolean;
  taxPercentage?: string | number | null;
  serviceChargeEnabled?: boolean;
  serviceChargePercentage?: string | number | null;
}

export async function fetchRestaurantProfileApi(
  signal?: AbortSignal,
): Promise<RestaurantWithSettingsDto> {
  return apiRequest<RestaurantWithSettingsDto>(API_ROUTES.RESTAURANT, {
    method: 'GET',
    useStaffToken: true,
    signal,
  });
}

export async function updateRestaurantProfileApi(
  payload: UpdateRestaurantProfilePayload,
): Promise<RestaurantWithSettingsDto> {
  return apiRequest<RestaurantWithSettingsDto>(API_ROUTES.RESTAURANT, {
    method: 'PATCH',
    body: payload,
    useStaffToken: true,
  });
}

export async function updateRestaurantSettingsApi(
  payload: UpdateRestaurantSettingsPayload,
): Promise<RestaurantSettingsDto> {
  return apiRequest<RestaurantSettingsDto>(`${API_ROUTES.RESTAURANT}/settings`, {
    method: 'PATCH',
    body: payload,
    useStaffToken: true,
  });
}
