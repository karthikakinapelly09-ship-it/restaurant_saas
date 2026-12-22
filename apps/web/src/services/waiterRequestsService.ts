import { API_ROUTES, type WaiterRequestDto, WaiterRequestStatus } from '@restaurant-saas/shared';
import { apiRequest } from './apiClient';

export interface ListWaiterRequestsParams {
  status?: WaiterRequestStatus;
  activeOnly?: boolean;
  limit?: number;
}

export async function listWaiterRequestsApi(
  params: ListWaiterRequestsParams = {},
): Promise<WaiterRequestDto[]> {
  const query = new URLSearchParams();
  if (params.status) {
    query.set('status', params.status);
  }
  if (params.activeOnly !== undefined) {
    query.set('activeOnly', String(params.activeOnly));
  }
  if (params.limit !== undefined) {
    query.set('limit', String(params.limit));
  }

  const suffix = query.toString() ? `?${query.toString()}` : '';
  return apiRequest<WaiterRequestDto[]>(`${API_ROUTES.WAITER_REQUESTS}${suffix}`, {
    method: 'GET',
    useStaffToken: true,
  });
}

export async function acknowledgeWaiterRequestApi(requestId: string): Promise<WaiterRequestDto> {
  return apiRequest<WaiterRequestDto>(
    `${API_ROUTES.WAITER_REQUESTS}/${encodeURIComponent(requestId)}/acknowledge`,
    {
      method: 'PATCH',
      useStaffToken: true,
    },
  );
}

export async function resolveWaiterRequestApi(requestId: string): Promise<WaiterRequestDto> {
  return apiRequest<WaiterRequestDto>(
    `${API_ROUTES.WAITER_REQUESTS}/${encodeURIComponent(requestId)}/resolve`,
    {
      method: 'PATCH',
      useStaffToken: true,
    },
  );
}
