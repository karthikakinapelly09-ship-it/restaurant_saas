import { API_ROUTES, type TableDto } from '@restaurant-saas/shared';
import { apiRequest } from './apiClient';

export interface SaveTablePayload {
  tableNumber?: string;
  capacity?: number;
  isActive?: boolean;
}

export async function listTablesApi(
  includeInactive = true,
  signal?: AbortSignal,
): Promise<TableDto[]> {
  return apiRequest<TableDto[]>(
    `${API_ROUTES.TABLES}?includeInactive=${includeInactive ? 'true' : 'false'}`,
    {
      method: 'GET',
      useStaffToken: true,
      signal,
    },
  );
}

export async function createTableApi(payload: SaveTablePayload): Promise<TableDto> {
  return apiRequest<TableDto>(API_ROUTES.TABLES, {
    method: 'POST',
    body: payload,
    useStaffToken: true,
  });
}

export async function updateTableApi(
  tableId: string,
  payload: SaveTablePayload,
): Promise<TableDto> {
  return apiRequest<TableDto>(`${API_ROUTES.TABLES}/${encodeURIComponent(tableId)}`, {
    method: 'PATCH',
    body: payload,
    useStaffToken: true,
  });
}

export async function regenerateTableQrApi(tableId: string): Promise<TableDto> {
  return apiRequest<TableDto>(`${API_ROUTES.TABLES}/${encodeURIComponent(tableId)}/regenerate-qr`, {
    method: 'POST',
    useStaffToken: true,
  });
}

export async function deleteTableApi(tableId: string): Promise<void> {
  await apiRequest<{ deleted: true; id: string }>(
    `${API_ROUTES.TABLES}/${encodeURIComponent(tableId)}`,
    {
      method: 'DELETE',
      useStaffToken: true,
    },
  );
}
