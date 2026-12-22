import { API_ROUTES, type MenuCategoryDto, type MenuItemDto } from '@restaurant-saas/shared';
import { apiRequest } from './apiClient';

export interface SaveCategoryPayload {
  name?: string;
  description?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export interface SaveMenuItemPayload {
  categoryId?: string;
  name?: string;
  description?: string | null;
  price?: string | number;
  imageUrl?: string | null;
  isAvailable?: boolean;
  isVegetarian?: boolean;
  preparationTimeMinutes?: number | null;
}

export async function listCategoriesApi(
  includeInactive = true,
  signal?: AbortSignal,
): Promise<MenuCategoryDto[]> {
  return apiRequest<MenuCategoryDto[]>(
    `${API_ROUTES.MENU}/categories?includeInactive=${includeInactive ? 'true' : 'false'}`,
    {
      method: 'GET',
      useStaffToken: true,
      signal,
    },
  );
}

export async function createCategoryApi(payload: SaveCategoryPayload): Promise<MenuCategoryDto> {
  return apiRequest<MenuCategoryDto>(`${API_ROUTES.MENU}/categories`, {
    method: 'POST',
    body: payload,
    useStaffToken: true,
  });
}

export async function updateCategoryApi(
  categoryId: string,
  payload: SaveCategoryPayload,
): Promise<MenuCategoryDto> {
  return apiRequest<MenuCategoryDto>(
    `${API_ROUTES.MENU}/categories/${encodeURIComponent(categoryId)}`,
    {
      method: 'PATCH',
      body: payload,
      useStaffToken: true,
    },
  );
}

export async function deleteCategoryApi(categoryId: string): Promise<void> {
  await apiRequest<{ deleted: true; id: string }>(
    `${API_ROUTES.MENU}/categories/${encodeURIComponent(categoryId)}`,
    {
      method: 'DELETE',
      useStaffToken: true,
    },
  );
}

export async function listMenuItemsApi(
  categoryId?: string,
  signal?: AbortSignal,
): Promise<MenuItemDto[]> {
  const query = categoryId ? `?categoryId=${encodeURIComponent(categoryId)}` : '';
  return apiRequest<MenuItemDto[]>(`${API_ROUTES.MENU}/items${query}`, {
    method: 'GET',
    useStaffToken: true,
    signal,
  });
}

export async function createMenuItemApi(payload: SaveMenuItemPayload): Promise<MenuItemDto> {
  return apiRequest<MenuItemDto>(`${API_ROUTES.MENU}/items`, {
    method: 'POST',
    body: payload,
    useStaffToken: true,
  });
}

export async function updateMenuItemApi(
  itemId: string,
  payload: SaveMenuItemPayload,
): Promise<MenuItemDto> {
  return apiRequest<MenuItemDto>(`${API_ROUTES.MENU}/items/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    body: payload,
    useStaffToken: true,
  });
}

export async function toggleMenuItemAvailabilityApi(
  itemId: string,
  isAvailable: boolean,
): Promise<MenuItemDto> {
  return apiRequest<MenuItemDto>(
    `${API_ROUTES.MENU}/items/${encodeURIComponent(itemId)}/availability`,
    {
      method: 'PATCH',
      body: { isAvailable },
      useStaffToken: true,
    },
  );
}

export async function deleteMenuItemApi(itemId: string): Promise<void> {
  await apiRequest<{ deleted: true; id: string }>(
    `${API_ROUTES.MENU}/items/${encodeURIComponent(itemId)}`,
    {
      method: 'DELETE',
      useStaffToken: true,
    },
  );
}

export interface UploadMenuImageResponse {
  imageUrl: string;
  relativePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image file'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export async function uploadMenuImageApi(file: File): Promise<UploadMenuImageResponse> {
  const dataBase64 = await readFileAsDataUrl(file);
  return apiRequest<UploadMenuImageResponse>(`${API_ROUTES.MENU}/images/upload`, {
    method: 'POST',
    body: {
      fileName: file.name,
      mimeType: file.type,
      dataBase64,
    },
    useStaffToken: true,
  });
}
