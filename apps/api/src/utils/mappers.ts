import type {
  MenuCategoryDto,
  MenuItemDto,
  OrderDetailDto,
  OrderItemDto,
  OrderStatus,
  PaymentAuditLogDto,
  PaymentDto,
  PaymentMethod,
  PaymentStatus,
  RestaurantDto,
  RestaurantSettingsDto,
  StaffRole,
  TableDto,
  WaiterRequestDto,
  WaiterRequestStatus,
} from '@restaurant-saas/shared';
import type {
  MenuCategory,
  MenuItem,
  Order,
  OrderItem,
  Payment,
  PaymentAuditLog,
  Restaurant,
  RestaurantSettings,
  Staff,
  Table,
  WaiterRequest,
} from '@prisma/client';

export function toRestaurantDto(restaurant: Restaurant): RestaurantDto {
  return {
    id: restaurant.id,
    name: restaurant.name,
    slug: restaurant.slug,
    description: restaurant.description,
    logoUrl: restaurant.logoUrl,
    address: restaurant.address,
    phone: restaurant.phone,
    email: restaurant.email,
    currency: restaurant.currency,
    isActive: restaurant.isActive,
    createdAt: restaurant.createdAt.toISOString(),
    updatedAt: restaurant.updatedAt.toISOString(),
  };
}

export function toRestaurantSettingsDto(settings: RestaurantSettings): RestaurantSettingsDto {
  return {
    id: settings.id,
    restaurantId: settings.restaurantId,
    allowPayAtCounter: settings.allowPayAtCounter,
    allowCashAtTable: settings.allowCashAtTable,
    allowUpi: settings.allowUpi,
    upiId: settings.upiId,
    upiPayeeName: settings.upiPayeeName,
    taxEnabled: settings.taxEnabled,
    taxPercentage: settings.taxPercentage !== null ? settings.taxPercentage.toFixed(2) : null,
    serviceChargeEnabled: settings.serviceChargeEnabled,
    serviceChargePercentage:
      settings.serviceChargePercentage !== null
        ? settings.serviceChargePercentage.toFixed(2)
        : null,
    createdAt: settings.createdAt.toISOString(),
    updatedAt: settings.updatedAt.toISOString(),
  };
}

export function toMenuCategoryDto(category: MenuCategory): MenuCategoryDto {
  return {
    id: category.id,
    restaurantId: category.restaurantId,
    name: category.name,
    description: category.description,
    displayOrder: category.displayOrder,
    isActive: category.isActive,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}

export function toMenuItemDto(item: MenuItem): MenuItemDto {
  return {
    id: item.id,
    restaurantId: item.restaurantId,
    categoryId: item.categoryId,
    name: item.name,
    description: item.description,
    price: item.price.toFixed(2),
    imageUrl: item.imageUrl,
    isAvailable: item.isAvailable,
    isVegetarian: item.isVegetarian,
    preparationTimeMinutes: item.preparationTimeMinutes,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export function toTableDto(table: Table): TableDto {
  return {
    id: table.id,
    restaurantId: table.restaurantId,
    tableNumber: table.tableNumber,
    qrToken: table.qrToken,
    capacity: table.capacity,
    isActive: table.isActive,
    createdAt: table.createdAt.toISOString(),
    updatedAt: table.updatedAt.toISOString(),
  };
}

export function toOrderItemDto(item: OrderItem): OrderItemDto {
  return {
    id: item.id,
    restaurantId: item.restaurantId,
    orderId: item.orderId,
    menuItemId: item.menuItemId,
    quantity: item.quantity,
    itemName: item.itemName,
    unitPrice: item.unitPrice.toFixed(2),
    totalPrice: item.totalPrice.toFixed(2),
    specialInstructions: item.specialInstructions,
  };
}

export function toPaymentDto(payment: Payment): PaymentDto {
  return {
    id: payment.id,
    restaurantId: payment.restaurantId,
    orderId: payment.orderId,
    paymentMethod: payment.paymentMethod as PaymentMethod,
    amount: payment.amount.toFixed(2),
    status: payment.status as PaymentStatus,
    transactionReference: payment.transactionReference,
    verifiedByStaffId: payment.verifiedByStaffId,
    verifiedAt: payment.verifiedAt ? payment.verifiedAt.toISOString() : null,
    refundReference: payment.refundReference,
    refundReason: payment.refundReason,
    refundedByStaffId: payment.refundedByStaffId,
    refundedAt: payment.refundedAt ? payment.refundedAt.toISOString() : null,
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString(),
  };
}

export function toPaymentAuditLogDto(
  entry: PaymentAuditLog & { performedByStaff?: { name: string } | null },
): PaymentAuditLogDto {
  return {
    id: entry.id,
    restaurantId: entry.restaurantId,
    orderId: entry.orderId,
    paymentId: entry.paymentId,
    performedByStaffId: entry.performedByStaffId,
    performedByRole: (entry.performedByRole as StaffRole | null) ?? null,
    performedByName: entry.performedByStaff?.name ?? null,
    attemptedStatus: entry.attemptedStatus as PaymentStatus,
    previousStatus: (entry.previousStatus as PaymentStatus | null) ?? null,
    newStatus: (entry.newStatus as PaymentStatus | null) ?? null,
    succeeded: entry.succeeded,
    failureReason: entry.failureReason,
    transactionReference: entry.transactionReference,
    refundReference: entry.refundReference,
    note: entry.note,
    createdAt: entry.createdAt.toISOString(),
  };
}

export type OrderWithRelations = Order & {
  table: Pick<Table, 'id' | 'tableNumber'>;
  items: OrderItem[];
  payments: Payment[];
};

export function toOrderDetailDto(order: OrderWithRelations): OrderDetailDto {
  return {
    id: order.id,
    restaurantId: order.restaurantId,
    tableId: order.tableId,
    orderNumber: order.orderNumber,
    orderStatus: order.orderStatus as OrderStatus,
    paymentStatus: order.paymentStatus as PaymentStatus,
    paymentMethod: order.paymentMethod as PaymentMethod,
    subtotal: order.subtotal.toFixed(2),
    taxAmount: order.taxAmount.toFixed(2),
    serviceCharge: order.serviceCharge.toFixed(2),
    discountAmount: order.discountAmount.toFixed(2),
    totalAmount: order.totalAmount.toFixed(2),
    idempotencyKey: order.idempotencyKey,
    specialInstructions: order.specialInstructions,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    table: {
      id: order.table.id,
      tableNumber: order.table.tableNumber,
    },
    items: order.items.map(toOrderItemDto),
    payments: order.payments.map(toPaymentDto),
  };
}

export type WaiterRequestWithRelations = WaiterRequest & {
  restaurant: Pick<Restaurant, 'id' | 'name'>;
  table: Pick<Table, 'id' | 'tableNumber'>;
  acknowledgedByStaff: Pick<Staff, 'id' | 'name' | 'role'> | null;
  resolvedByStaff: Pick<Staff, 'id' | 'name' | 'role'> | null;
};

export function toWaiterRequestDto(request: WaiterRequestWithRelations): WaiterRequestDto {
  return {
    id: request.id,
    restaurantId: request.restaurantId,
    tableId: request.tableId,
    status: request.status as WaiterRequestStatus,
    requestedAt: request.requestedAt.toISOString(),
    acknowledgedAt: request.acknowledgedAt ? request.acknowledgedAt.toISOString() : null,
    resolvedAt: request.resolvedAt ? request.resolvedAt.toISOString() : null,
    acknowledgedByStaffId: request.acknowledgedByStaffId,
    resolvedByStaffId: request.resolvedByStaffId,
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
    restaurant: {
      id: request.restaurant.id,
      name: request.restaurant.name,
    },
    table: {
      id: request.table.id,
      tableNumber: request.table.tableNumber,
    },
    acknowledgedByStaff: request.acknowledgedByStaff
      ? {
          id: request.acknowledgedByStaff.id,
          name: request.acknowledgedByStaff.name,
          role: request.acknowledgedByStaff.role as StaffRole,
        }
      : null,
    resolvedByStaff: request.resolvedByStaff
      ? {
          id: request.resolvedByStaff.id,
          name: request.resolvedByStaff.name,
          role: request.resolvedByStaff.role as StaffRole,
        }
      : null,
  };
}
