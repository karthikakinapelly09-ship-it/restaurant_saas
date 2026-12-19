import {
  API_ROUTES,
  type OrderDetailDto,
  type OrderStatus,
  type PaymentAuditLogDto,
  type PaymentStatus,
} from '@restaurant-saas/shared';
import { apiRequest } from './apiClient';

export interface ListStaffOrdersFilters {
  orderStatus?: OrderStatus;
  paymentStatus?: PaymentStatus;
  tableId?: string;
  sort?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

export async function listStaffOrdersApi(
  filters: ListStaffOrdersFilters = {},
  signal?: AbortSignal,
): Promise<OrderDetailDto[]> {
  const params = new URLSearchParams();
  if (filters.orderStatus) {
    params.set('orderStatus', filters.orderStatus);
  }
  if (filters.paymentStatus) {
    params.set('paymentStatus', filters.paymentStatus);
  }
  if (filters.tableId) {
    params.set('tableId', filters.tableId);
  }
  if (filters.sort) {
    params.set('sort', filters.sort);
  }
  if (filters.limit !== undefined) {
    params.set('limit', String(filters.limit));
  }
  if (filters.offset !== undefined) {
    params.set('offset', String(filters.offset));
  }

  const query = params.toString();
  return apiRequest<OrderDetailDto[]>(`${API_ROUTES.ORDERS}${query ? `?${query}` : ''}`, {
    method: 'GET',
    useStaffToken: true,
    signal,
  });
}

export async function updateOrderStatusApi(
  orderId: string,
  orderStatus: OrderStatus,
): Promise<OrderDetailDto> {
  return apiRequest<OrderDetailDto>(`${API_ROUTES.ORDERS}/${encodeURIComponent(orderId)}/status`, {
    method: 'PATCH',
    body: { orderStatus },
    useStaffToken: true,
  });
}

export async function cancelStaffOrderApi(orderId: string): Promise<OrderDetailDto> {
  return apiRequest<OrderDetailDto>(`${API_ROUTES.ORDERS}/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    useStaffToken: true,
  });
}

export interface UpdateOrderPaymentOptions {
  transactionReference?: string | null;
  refundReference?: string | null;
  refundReason?: string | null;
  note?: string | null;
}

export async function updateOrderPaymentApi(
  orderId: string,
  status: PaymentStatus,
  referenceOrOptions?: string | null | UpdateOrderPaymentOptions,
): Promise<OrderDetailDto> {
  const options: UpdateOrderPaymentOptions =
    typeof referenceOrOptions === 'string' || referenceOrOptions === null
      ? { transactionReference: referenceOrOptions }
      : (referenceOrOptions ?? {});

  return apiRequest<OrderDetailDto>(`${API_ROUTES.ORDERS}/${encodeURIComponent(orderId)}/payment`, {
    method: 'PATCH',
    body: {
      status,
      ...(options.transactionReference !== undefined
        ? { transactionReference: options.transactionReference }
        : {}),
      ...(options.refundReference !== undefined
        ? { refundReference: options.refundReference }
        : {}),
      ...(options.refundReason !== undefined ? { refundReason: options.refundReason } : {}),
      ...(options.note !== undefined ? { note: options.note } : {}),
    },
    useStaffToken: true,
  });
}

export async function getOrderPaymentAuditApi(
  orderId: string,
  signal?: AbortSignal,
): Promise<PaymentAuditLogDto[]> {
  return apiRequest<PaymentAuditLogDto[]>(
    `${API_ROUTES.ORDERS}/${encodeURIComponent(orderId)}/payment-audit`,
    {
      method: 'GET',
      useStaffToken: true,
      signal,
    },
  );
}
