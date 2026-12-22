import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  StaffRole,
  WaiterRequestStatus,
} from '../enums/index.js';

export const DEFAULT_CURRENCY = 'INR';

export const API_ROUTES = {
  HEALTH: '/api/health',
  AUTH: '/api/auth',
  RESTAURANT: '/api/restaurant',
  MENU: '/api/menu',
  TABLES: '/api/tables',
  PUBLIC: '/api/public',
  ORDERS: '/api/orders',
  WAITER_REQUESTS: '/api/waiter-requests',
} as const;

export const ALLOWED_ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  [OrderStatus.NEW]: [OrderStatus.ACCEPTED],
  [OrderStatus.ACCEPTED]: [OrderStatus.PREPARING],
  [OrderStatus.PREPARING]: [OrderStatus.READY],
  [OrderStatus.READY]: [OrderStatus.SERVED],
  [OrderStatus.SERVED]: [],
  [OrderStatus.CANCELLED]: [],
};

export const ALLOWED_PAYMENT_STATUS_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  [PaymentStatus.PENDING]: [PaymentStatus.PAID, PaymentStatus.FAILED],
  [PaymentStatus.FAILED]: [PaymentStatus.PENDING, PaymentStatus.PAID],
  [PaymentStatus.PAID]: [PaymentStatus.REFUNDED],
  [PaymentStatus.REFUNDED]: [],
};

export const ALLOWED_WAITER_REQUEST_STATUS_TRANSITIONS: Record<
  WaiterRequestStatus,
  readonly WaiterRequestStatus[]
> = {
  [WaiterRequestStatus.PENDING]: [WaiterRequestStatus.ACKNOWLEDGED, WaiterRequestStatus.RESOLVED],
  [WaiterRequestStatus.ACKNOWLEDGED]: [WaiterRequestStatus.RESOLVED],
  [WaiterRequestStatus.RESOLVED]: [],
};

export const SOCKET_EVENTS = {
  NEW_ORDER: 'new_order',
  ORDER_ACCEPTED: 'order_accepted',
  ORDER_PREPARING: 'order_preparing',
  ORDER_READY: 'order_ready',
  ORDER_SERVED: 'order_served',
  ORDER_CANCELLED: 'order_cancelled',
  PAYMENT_UPDATED: 'payment_updated',
  WAITER_REQUESTED: 'waiter_requested',
  WAITER_ACKNOWLEDGED: 'waiter_acknowledged',
  WAITER_RESOLVED: 'waiter_resolved',
  JOIN_RESTAURANT_ROOM: 'join_restaurant_room',
  JOIN_ORDER_ROOM: 'join_order_room',
  SYNC_ORDERS: 'sync_orders',
  SYNC_ORDER: 'sync_order',
  SYNC_WAITER_REQUESTS: 'sync_waiter_requests',
} as const;

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  [StaffRole.OWNER]: 'Owner',
  [StaffRole.ADMIN]: 'Admin',
  [StaffRole.KITCHEN]: 'Kitchen Staff',
  [StaffRole.WAITER]: 'Waiter',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  [OrderStatus.NEW]: 'New',
  [OrderStatus.ACCEPTED]: 'Accepted',
  [OrderStatus.PREPARING]: 'Preparing',
  [OrderStatus.READY]: 'Ready',
  [OrderStatus.SERVED]: 'Served',
  [OrderStatus.CANCELLED]: 'Cancelled',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  [PaymentStatus.PENDING]: 'Pending',
  [PaymentStatus.PAID]: 'Paid',
  [PaymentStatus.FAILED]: 'Failed',
  [PaymentStatus.REFUNDED]: 'Refunded',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  [PaymentMethod.PAY_AT_COUNTER]: 'Pay at Counter',
  [PaymentMethod.CASH_AT_TABLE]: 'Cash at Table',
  [PaymentMethod.UPI]: 'UPI',
};

export const WAITER_REQUEST_STATUS_LABELS: Record<WaiterRequestStatus, string> = {
  [WaiterRequestStatus.PENDING]: 'Pending',
  [WaiterRequestStatus.ACKNOWLEDGED]: 'Acknowledged',
  [WaiterRequestStatus.RESOLVED]: 'Resolved',
};
