import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  StaffRole,
  WaiterRequestStatus,
} from '../enums/index.js';

export interface TenantScopedEntity {
  id: string;
  restaurantId: string;
}

export interface RestaurantDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  currency: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantSettingsDto extends TenantScopedEntity {
  allowPayAtCounter: boolean;
  allowCashAtTable: boolean;
  allowUpi: boolean;
  upiId: string | null;
  upiPayeeName: string | null;
  taxEnabled: boolean;
  taxPercentage: string | null;
  serviceChargeEnabled: boolean;
  serviceChargePercentage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffDto extends TenantScopedEntity {
  name: string;
  email: string;
  role: StaffRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TableDto extends TenantScopedEntity {
  tableNumber: string;
  qrToken: string;
  capacity: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MenuCategoryDto extends TenantScopedEntity {
  name: string;
  description: string | null;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MenuItemDto extends TenantScopedEntity {
  categoryId: string;
  name: string;
  description: string | null;
  price: string;
  imageUrl: string | null;
  isAvailable: boolean;
  isVegetarian: boolean;
  preparationTimeMinutes: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDto extends TenantScopedEntity {
  tableId: string;
  orderNumber: number;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  subtotal: string;
  taxAmount: string;
  serviceCharge: string;
  discountAmount: string;
  totalAmount: string;
  idempotencyKey: string | null;
  specialInstructions: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDetailDto extends OrderDto {
  table: {
    id: string;
    tableNumber: string;
  };
  items: OrderItemDto[];
  payments: PaymentDto[];
}

export interface CreateOrderResultDto {
  order: OrderDetailDto;
  deduplicated: boolean;
  customerOrderToken: string;
}

export interface OrderItemDto extends TenantScopedEntity {
  orderId: string;
  menuItemId: string;
  quantity: number;
  itemName: string;
  unitPrice: string;
  totalPrice: string;
  specialInstructions: string | null;
}

export interface PaymentDto extends TenantScopedEntity {
  orderId: string;
  paymentMethod: PaymentMethod;
  amount: string;
  status: PaymentStatus;
  transactionReference: string | null;
  verifiedByStaffId: string | null;
  verifiedAt: string | null;
  refundReference?: string | null;
  refundReason?: string | null;
  refundedByStaffId?: string | null;
  refundedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentAuditLogDto extends TenantScopedEntity {
  orderId: string;
  paymentId: string | null;
  performedByStaffId: string | null;
  performedByRole: StaffRole | null;
  performedByName: string | null;
  attemptedStatus: PaymentStatus;
  previousStatus: PaymentStatus | null;
  newStatus: PaymentStatus | null;
  succeeded: boolean;
  failureReason: string | null;
  transactionReference: string | null;
  refundReference: string | null;
  note: string | null;
  createdAt: string;
}

export interface HealthCheckResponse {
  status: 'ok' | 'degraded';
  service: string;
  environment: string;
  timestamp: string;
  database: {
    status: 'connected' | 'disconnected';
  };
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface LoginRequestDto {
  restaurantSlug?: string;
  email: string;
  password: string;
}

export interface AuthRestaurantSummary {
  id: string;
  name: string;
  slug: string;
  currency: string;
  isActive: boolean;
}

export interface AuthLoginResponseDto {
  accessToken: string;
  expiresIn: string;
  staff: StaffDto;
  restaurant: AuthRestaurantSummary;
}

export interface AuthMeResponseDto {
  staff: StaffDto;
  restaurant: AuthRestaurantSummary;
}

export interface RestaurantWithSettingsDto {
  restaurant: RestaurantDto;
  settings: RestaurantSettingsDto | null;
}

export interface MenuCategoryWithItemsDto extends MenuCategoryDto {
  items: MenuItemDto[];
}

export interface PublicRestaurantInfoDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  currency: string;
}

export interface PublicTableInfoDto {
  id: string;
  tableNumber: string;
  capacity: number;
}

export interface PublicRestaurantSettingsDto {
  allowPayAtCounter: boolean;
  allowCashAtTable: boolean;
  allowUpi: boolean;
  upiId: string | null;
  upiPayeeName: string | null;
  taxEnabled: boolean;
  taxPercentage: string | null;
  serviceChargeEnabled: boolean;
  serviceChargePercentage: string | null;
}

export interface PublicMenuByQrResponseDto {
  restaurant: PublicRestaurantInfoDto;
  table: PublicTableInfoDto;
  settings: PublicRestaurantSettingsDto;
  categories: MenuCategoryWithItemsDto[];
  activeWaiterRequest?: WaiterRequestDto | null;
}

export interface WaiterRequestStaffSummaryDto {
  id: string;
  name: string;
  role: StaffRole;
}

export interface WaiterRequestDto extends TenantScopedEntity {
  tableId: string;
  status: WaiterRequestStatus;
  requestedAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  acknowledgedByStaffId: string | null;
  resolvedByStaffId: string | null;
  createdAt: string;
  updatedAt: string;
  restaurant: {
    id: string;
    name: string;
  };
  table: {
    id: string;
    tableNumber: string;
  };
  acknowledgedByStaff: WaiterRequestStaffSummaryDto | null;
  resolvedByStaff: WaiterRequestStaffSummaryDto | null;
}

export type WaiterRequestRealtimeEventName =
  'waiter_requested' | 'waiter_acknowledged' | 'waiter_resolved';

export interface WaiterRequestRealtimeEventPayload {
  event: WaiterRequestRealtimeEventName;
  restaurantId: string;
  waiterRequest: WaiterRequestDto;
  emittedAt: string;
}

export type OrderRealtimeEventName =
  | 'new_order'
  | 'order_accepted'
  | 'order_preparing'
  | 'order_ready'
  | 'order_served'
  | 'order_cancelled'
  | 'payment_updated';

export interface OrderRealtimeEventPayload {
  event: OrderRealtimeEventName;
  restaurantId: string;
  order: OrderDetailDto;
  emittedAt: string;
}

export interface SocketAckSuccess<T> {
  ok: true;
  data: T;
}

export interface SocketAckError {
  ok: false;
  error: {
    code: string;
    message: string;
  };
}

export type SocketAckResponse<T> = SocketAckSuccess<T> | SocketAckError;
