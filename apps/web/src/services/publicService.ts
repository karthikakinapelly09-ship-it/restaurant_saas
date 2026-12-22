import {
  API_ROUTES,
  type CreateOrderResultDto,
  type OrderDetailDto,
  type PaymentMethod,
  type PublicMenuByQrResponseDto,
  type WaiterRequestDto,
} from '@restaurant-saas/shared';
import { apiRequest } from './apiClient';

export interface CreatePublicOrderPayload {
  paymentMethod: PaymentMethod;
  items: Array<{
    menuItemId: string;
    quantity: number;
    specialInstructions?: string | null;
  }>;
  specialInstructions?: string | null;
}

export async function fetchPublicMenuByQrApi(
  qrToken: string,
  restaurantSlug?: string,
  signal?: AbortSignal,
): Promise<PublicMenuByQrResponseDto> {
  const query = restaurantSlug ? `?restaurantSlug=${encodeURIComponent(restaurantSlug)}` : '';
  return apiRequest<PublicMenuByQrResponseDto>(
    `${API_ROUTES.PUBLIC}/qr/${encodeURIComponent(qrToken)}${query}`,
    {
      method: 'GET',
      signal,
      skipUnauthorizedHandler: true,
    },
  );
}

export async function createPublicOrderApi(
  qrToken: string,
  payload: CreatePublicOrderPayload,
  idempotencyKey: string,
): Promise<CreateOrderResultDto> {
  return apiRequest<CreateOrderResultDto>(
    `${API_ROUTES.PUBLIC}/qr/${encodeURIComponent(qrToken)}/orders`,
    {
      method: 'POST',
      body: payload,
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
      skipUnauthorizedHandler: true,
    },
  );
}

export async function fetchPublicOrderApi(
  qrToken: string,
  orderId: string,
  customerOrderToken: string,
  signal?: AbortSignal,
): Promise<OrderDetailDto> {
  return apiRequest<OrderDetailDto>(
    `${API_ROUTES.PUBLIC}/qr/${encodeURIComponent(qrToken)}/orders/${encodeURIComponent(orderId)}`,
    {
      method: 'GET',
      headers: {
        'x-order-token': customerOrderToken,
      },
      signal,
      skipUnauthorizedHandler: true,
    },
  );
}

export async function createPublicWaiterRequestApi(qrToken: string): Promise<WaiterRequestDto> {
  return apiRequest<WaiterRequestDto>(
    `${API_ROUTES.PUBLIC}/qr/${encodeURIComponent(qrToken)}/waiter-requests`,
    {
      method: 'POST',
      body: {},
      skipUnauthorizedHandler: true,
    },
  );
}

export async function fetchPublicWaiterRequestApi(
  qrToken: string,
  requestId?: string,
  signal?: AbortSignal,
): Promise<WaiterRequestDto | null> {
  const query = requestId ? `?requestId=${encodeURIComponent(requestId)}` : '';
  return apiRequest<WaiterRequestDto | null>(
    `${API_ROUTES.PUBLIC}/qr/${encodeURIComponent(qrToken)}/waiter-requests/active${query}`,
    {
      method: 'GET',
      signal,
      skipUnauthorizedHandler: true,
    },
  );
}
