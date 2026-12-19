import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  ALLOWED_ORDER_STATUS_TRANSITIONS,
  ALLOWED_PAYMENT_STATUS_TRANSITIONS,
  type CreateOrderResultDto,
  type OrderDetailDto,
  type OrderRealtimeEventName,
  OrderStatus,
  type PaymentAuditLogDto,
  PaymentMethod,
  PaymentStatus,
  SOCKET_EVENTS,
  StaffRole,
} from '@restaurant-saas/shared';
import { prisma } from '../../config/prisma.js';
import { emitOrderEvent } from '../../realtime/socketServer.js';
import { AppError } from '../../utils/appError.js';
import { signCustomerOrderToken, verifyCustomerOrderToken } from '../../utils/jwt.js';
import {
  toOrderDetailDto,
  toPaymentAuditLogDto,
  type OrderWithRelations,
} from '../../utils/mappers.js';
import { isPrismaKnownError } from '../../utils/prismaErrors.js';
import { calculateOrderFinancials } from './orderCalculations.js';
import type { ListOrdersQueryInput, UpdateOrderPaymentBodyInput } from './orders.schema.js';

const ORDER_INCLUDE = {
  table: {
    select: {
      id: true,
      tableNumber: true,
    },
  },
  items: {
    orderBy: { id: 'asc' as const },
  },
  payments: {
    orderBy: { createdAt: 'asc' as const },
  },
};

interface CreateOrderLineInput {
  menuItemId: string;
  quantity: number;
  specialInstructions?: string | null;
}

interface CreateOrderCoreInput {
  restaurantId: string;
  tableId: string;
  paymentMethod: PaymentMethod;
  items: CreateOrderLineInput[];
  specialInstructions?: string | null;
  idempotencyKey?: string;
}

function isPaymentMethodEnabled(
  settings: {
    allowPayAtCounter: boolean;
    allowCashAtTable: boolean;
    allowUpi: boolean;
    upiId: string | null;
  } | null,
  method: PaymentMethod,
): boolean {
  if (!settings) {
    return method !== PaymentMethod.UPI;
  }
  switch (method) {
    case PaymentMethod.PAY_AT_COUNTER:
      return settings.allowPayAtCounter;
    case PaymentMethod.CASH_AT_TABLE:
      return settings.allowCashAtTable;
    case PaymentMethod.UPI:
      return settings.allowUpi && Boolean(settings.upiId && settings.upiId.trim().length > 0);
  }
}

function getUniqueTarget(error: Prisma.PrismaClientKnownRequestError): string {
  const target = error.meta?.target;
  return Array.isArray(target) ? target.join(',') : String(target ?? '');
}

function computeOrderIdempotencyHash(input: CreateOrderCoreInput): string {
  const normalizedItems = [...input.items]
    .map((item) => ({
      menuItemId: item.menuItemId,
      quantity: item.quantity,
      specialInstructions: item.specialInstructions ?? null,
    }))
    .sort(
      (a, b) =>
        a.menuItemId.localeCompare(b.menuItemId) ||
        a.quantity - b.quantity ||
        (a.specialInstructions ?? '').localeCompare(b.specialInstructions ?? ''),
    );

  const canonical = JSON.stringify({
    tableId: input.tableId,
    paymentMethod: input.paymentMethod,
    specialInstructions: input.specialInstructions ?? null,
    items: normalizedItems,
  });

  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function buildOrderCreateResult(
  order: OrderWithRelations,
  deduplicated: boolean,
): CreateOrderResultDto {
  const orderDto = toOrderDetailDto(order);
  return {
    order: orderDto,
    deduplicated,
    customerOrderToken: signCustomerOrderToken({
      orderId: orderDto.id,
      restaurantId: orderDto.restaurantId,
      tableId: orderDto.tableId,
    }),
  };
}

function assertIdempotencyMatch(
  existing: OrderWithRelations,
  input: CreateOrderCoreInput,
  requestHash: string,
): CreateOrderResultDto {
  if (existing.tableId !== input.tableId || existing.idempotencyHash !== requestHash) {
    throw new AppError(
      'Idempotency key has already been used with different order contents',
      409,
      'IDEMPOTENCY_CONFLICT',
    );
  }
  return buildOrderCreateResult(existing, true);
}

async function createOrderCore(input: CreateOrderCoreInput): Promise<CreateOrderResultDto> {
  const table = await prisma.table.findFirst({
    where: {
      id: input.tableId,
      restaurantId: input.restaurantId,
    },
    include: {
      restaurant: {
        include: {
          settings: true,
        },
      },
    },
  });

  if (!table || !table.isActive || !table.restaurant.isActive) {
    throw new AppError('Table not found or inactive for this restaurant', 404, 'TABLE_NOT_FOUND');
  }

  const requestHash = input.idempotencyKey ? computeOrderIdempotencyHash(input) : null;

  if (input.idempotencyKey && requestHash) {
    const existing = await prisma.order.findUnique({
      where: {
        restaurantId_idempotencyKey: {
          restaurantId: input.restaurantId,
          idempotencyKey: input.idempotencyKey,
        },
      },
      include: ORDER_INCLUDE,
    });

    if (existing) {
      return assertIdempotencyMatch(existing as OrderWithRelations, input, requestHash);
    }
  }

  const settings = table.restaurant.settings;
  if (!isPaymentMethodEnabled(settings, input.paymentMethod)) {
    throw new AppError(
      `Payment method ${input.paymentMethod} is not enabled for this restaurant`,
      400,
      'PAYMENT_METHOD_DISABLED',
    );
  }

  const uniqueMenuItemIds = [...new Set(input.items.map((item) => item.menuItemId))];
  const menuItems = await prisma.menuItem.findMany({
    where: {
      restaurantId: input.restaurantId,
      id: { in: uniqueMenuItemIds },
    },
    include: {
      category: {
        select: { isActive: true },
      },
    },
  });

  const menuItemMap = new Map(menuItems.map((item) => [item.id, item]));

  for (const requestedId of uniqueMenuItemIds) {
    const found = menuItemMap.get(requestedId);
    if (!found) {
      throw new AppError(
        `Menu item ${requestedId} not found for this restaurant`,
        404,
        'MENU_ITEM_NOT_FOUND',
      );
    }
    if (!found.isAvailable || !found.category.isActive) {
      throw new AppError(
        `Menu item "${found.name}" is currently unavailable`,
        409,
        'MENU_ITEM_UNAVAILABLE',
      );
    }
  }

  const { preparedLines, subtotal, taxAmount, serviceCharge, discountAmount, totalAmount } =
    calculateOrderFinancials(
      input.items.map((line) => {
        const menuItem = menuItemMap.get(line.menuItemId)!;
        return {
          menuItemId: menuItem.id,
          itemName: menuItem.name,
          unitPrice: menuItem.price,
          quantity: line.quantity,
          specialInstructions: line.specialInstructions ?? null,
        };
      }),
      settings
        ? {
            taxEnabled: settings.taxEnabled,
            taxPercentage: settings.taxPercentage,
            serviceChargeEnabled: settings.serviceChargeEnabled,
            serviceChargePercentage: settings.serviceChargePercentage,
          }
        : null,
    );

  try {
    const createdOrder = await prisma.$transaction(async (tx) => {
      // Serialize per-restaurant order number allocation & idempotency checks without Redis
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.restaurantId}, 0))`;

      if (input.idempotencyKey && requestHash) {
        const existingInTx = await tx.order.findUnique({
          where: {
            restaurantId_idempotencyKey: {
              restaurantId: input.restaurantId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          include: ORDER_INCLUDE,
        });
        if (existingInTx) {
          return {
            result: assertIdempotencyMatch(existingInTx as OrderWithRelations, input, requestHash),
          };
        }
      }

      const maxOrder = await tx.order.aggregate({
        where: { restaurantId: input.restaurantId },
        _max: { orderNumber: true },
      });
      const nextOrderNumber = (maxOrder._max.orderNumber ?? 0) + 1;

      const order = await tx.order.create({
        data: {
          restaurantId: input.restaurantId,
          tableId: input.tableId,
          orderNumber: nextOrderNumber,
          orderStatus: OrderStatus.NEW,
          paymentStatus: PaymentStatus.PENDING,
          paymentMethod: input.paymentMethod,
          subtotal,
          taxAmount,
          serviceCharge,
          discountAmount,
          totalAmount,
          idempotencyKey: input.idempotencyKey ?? null,
          idempotencyHash: requestHash,
          specialInstructions: input.specialInstructions ?? null,
          items: {
            create: preparedLines,
          },
          payments: {
            create: {
              paymentMethod: input.paymentMethod,
              amount: totalAmount,
              status: PaymentStatus.PENDING,
            },
          },
        },
        include: ORDER_INCLUDE,
      });

      return {
        result: buildOrderCreateResult(order as OrderWithRelations, false),
      };
    });

    if (!createdOrder.result.deduplicated) {
      emitOrderEvent(SOCKET_EVENTS.NEW_ORDER, createdOrder.result.order);
    }

    return createdOrder.result;
  } catch (error) {
    if (isPrismaKnownError(error, 'P2002')) {
      const target = getUniqueTarget(error);
      if (target.includes('idempotency_key') && input.idempotencyKey && requestHash) {
        const existing = await prisma.order.findUnique({
          where: {
            restaurantId_idempotencyKey: {
              restaurantId: input.restaurantId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          include: ORDER_INCLUDE,
        });
        if (existing) {
          return assertIdempotencyMatch(existing as OrderWithRelations, input, requestHash);
        }
      }
    }
    throw error;
  }
}

export async function createOrderByQrToken(params: {
  qrToken: string;
  paymentMethod: PaymentMethod;
  items: CreateOrderLineInput[];
  specialInstructions?: string | null;
  idempotencyKey: string;
}): Promise<CreateOrderResultDto> {
  const table = await prisma.table.findUnique({
    where: { qrToken: params.qrToken },
    include: { restaurant: true },
  });

  if (!table || !table.isActive || !table.restaurant.isActive) {
    throw new AppError('Table QR code is invalid or inactive', 404, 'QR_TOKEN_NOT_FOUND');
  }

  return createOrderCore({
    restaurantId: table.restaurantId,
    tableId: table.id,
    paymentMethod: params.paymentMethod,
    items: params.items,
    specialInstructions: params.specialInstructions,
    idempotencyKey: params.idempotencyKey,
  });
}

export async function createOrderByStaff(params: {
  restaurantId: string;
  tableId: string;
  paymentMethod: PaymentMethod;
  items: CreateOrderLineInput[];
  specialInstructions?: string | null;
  idempotencyKey?: string;
}): Promise<CreateOrderResultDto> {
  return createOrderCore(params);
}

export async function listOrdersForRestaurant(
  restaurantId: string,
  filters: ListOrdersQueryInput,
): Promise<OrderDetailDto[]> {
  const orders = await prisma.order.findMany({
    where: {
      restaurantId,
      ...(filters.orderStatus ? { orderStatus: filters.orderStatus } : {}),
      ...(filters.paymentStatus ? { paymentStatus: filters.paymentStatus } : {}),
      ...(filters.tableId ? { tableId: filters.tableId } : {}),
    },
    include: ORDER_INCLUDE,
    orderBy: [{ createdAt: filters.sort }],
    take: filters.limit,
    skip: filters.offset,
  });

  return orders.map((order) => toOrderDetailDto(order as OrderWithRelations));
}

export async function getOrderByIdForRestaurant(
  restaurantId: string,
  orderId: string,
): Promise<OrderDetailDto> {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      restaurantId,
    },
    include: ORDER_INCLUDE,
  });

  if (!order) {
    throw new AppError('Order not found for this restaurant', 404, 'ORDER_NOT_FOUND');
  }

  return toOrderDetailDto(order as OrderWithRelations);
}

export async function getOrderByIdForCustomerQr(
  qrToken: string,
  orderId: string,
  customerOrderToken: string,
): Promise<OrderDetailDto> {
  const tokenPayload = verifyCustomerOrderToken(customerOrderToken);

  const table = await prisma.table.findUnique({
    where: { qrToken },
    include: { restaurant: true },
  });

  if (!table || !table.isActive || !table.restaurant.isActive) {
    throw new AppError('Table QR code is invalid or inactive', 404, 'QR_TOKEN_NOT_FOUND');
  }

  if (
    tokenPayload.sub !== orderId ||
    tokenPayload.restaurantId !== table.restaurantId ||
    tokenPayload.tableId !== table.id
  ) {
    throw new AppError('Customer order token does not match this order or table', 403, 'FORBIDDEN');
  }

  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      restaurantId: table.restaurantId,
      tableId: table.id,
    },
    include: ORDER_INCLUDE,
  });

  if (!order) {
    throw new AppError('Order not found for this table', 404, 'ORDER_NOT_FOUND');
  }

  return toOrderDetailDto(order as OrderWithRelations);
}

export async function updateOrderPreparationStatus(params: {
  restaurantId: string;
  orderId: string;
  nextStatus: OrderStatus;
  actorRole: StaffRole;
}): Promise<OrderDetailDto> {
  if (params.nextStatus === OrderStatus.CANCELLED) {
    throw new AppError(
      'Use the cancel endpoint to cancel an order',
      400,
      'INVALID_STATUS_TRANSITION',
    );
  }

  const existing = await prisma.order.findFirst({
    where: {
      id: params.orderId,
      restaurantId: params.restaurantId,
    },
  });

  if (!existing) {
    throw new AppError('Order not found for this restaurant', 404, 'ORDER_NOT_FOUND');
  }

  const currentStatus = existing.orderStatus as OrderStatus;
  const allowedNext = ALLOWED_ORDER_STATUS_TRANSITIONS[currentStatus];

  if (!allowedNext.includes(params.nextStatus)) {
    throw new AppError(
      `Cannot transition order from ${currentStatus} to ${params.nextStatus}`,
      400,
      'INVALID_STATUS_TRANSITION',
    );
  }

  const kitchenPrepStatuses: readonly OrderStatus[] = [
    OrderStatus.ACCEPTED,
    OrderStatus.PREPARING,
    OrderStatus.READY,
  ];

  if (
    kitchenPrepStatuses.includes(params.nextStatus) &&
    ![StaffRole.OWNER, StaffRole.ADMIN, StaffRole.KITCHEN].includes(params.actorRole)
  ) {
    throw new AppError(
      'Only OWNER, ADMIN, or KITCHEN staff can advance kitchen preparation statuses',
      403,
      'FORBIDDEN',
    );
  }

  const updated = await prisma.order.update({
    where: {
      restaurantId_id: {
        restaurantId: params.restaurantId,
        id: params.orderId,
      },
    },
    data: {
      orderStatus: params.nextStatus,
    },
    include: ORDER_INCLUDE,
  });

  const orderDto = toOrderDetailDto(updated as OrderWithRelations);
  const statusEventMap: Partial<Record<OrderStatus, OrderRealtimeEventName>> = {
    [OrderStatus.ACCEPTED]: SOCKET_EVENTS.ORDER_ACCEPTED,
    [OrderStatus.PREPARING]: SOCKET_EVENTS.ORDER_PREPARING,
    [OrderStatus.READY]: SOCKET_EVENTS.ORDER_READY,
    [OrderStatus.SERVED]: SOCKET_EVENTS.ORDER_SERVED,
  };
  const eventName = statusEventMap[params.nextStatus];
  if (eventName) {
    emitOrderEvent(eventName, orderDto);
  }

  return orderDto;
}

export async function cancelOrder(params: {
  restaurantId: string;
  orderId: string;
  actorRole: StaffRole;
}): Promise<OrderDetailDto> {
  if (params.actorRole === StaffRole.KITCHEN) {
    throw new AppError('Kitchen staff cannot cancel orders', 403, 'FORBIDDEN');
  }

  const existing = await prisma.order.findFirst({
    where: {
      id: params.orderId,
      restaurantId: params.restaurantId,
    },
  });

  if (!existing) {
    throw new AppError('Order not found for this restaurant', 404, 'ORDER_NOT_FOUND');
  }

  const currentStatus = existing.orderStatus as OrderStatus;
  if (currentStatus === OrderStatus.SERVED || currentStatus === OrderStatus.CANCELLED) {
    throw new AppError(
      `Cannot cancel an order that is already ${currentStatus}`,
      400,
      'INVALID_STATUS_TRANSITION',
    );
  }

  if (
    params.actorRole === StaffRole.WAITER &&
    currentStatus !== OrderStatus.NEW &&
    currentStatus !== OrderStatus.ACCEPTED
  ) {
    throw new AppError(
      'Waiters can only cancel orders before preparation starts',
      403,
      'FORBIDDEN',
    );
  }

  const updated = await prisma.order.update({
    where: {
      restaurantId_id: {
        restaurantId: params.restaurantId,
        id: params.orderId,
      },
    },
    data: {
      orderStatus: OrderStatus.CANCELLED,
    },
    include: ORDER_INCLUDE,
  });

  const orderDto = toOrderDetailDto(updated as OrderWithRelations);
  emitOrderEvent(SOCKET_EVENTS.ORDER_CANCELLED, orderDto);
  return orderDto;
}

interface RejectedPaymentTransition {
  statusCode: number;
  code: string;
  message: string;
}

function validatePaymentTransition(params: {
  currentPaymentStatus: PaymentStatus;
  nextPaymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  actorRole: StaffRole;
}): RejectedPaymentTransition | null {
  if (
    params.nextPaymentStatus === PaymentStatus.REFUNDED &&
    params.actorRole !== StaffRole.OWNER &&
    params.actorRole !== StaffRole.ADMIN
  ) {
    return {
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'Only OWNER or ADMIN staff can record payment refunds',
    };
  }

  if (params.currentPaymentStatus === params.nextPaymentStatus) {
    return {
      statusCode: 400,
      code: 'INVALID_PAYMENT_TRANSITION',
      message: `Payment status is already ${params.nextPaymentStatus}`,
    };
  }

  const allowedNext = ALLOWED_PAYMENT_STATUS_TRANSITIONS[params.currentPaymentStatus];
  if (!allowedNext.includes(params.nextPaymentStatus)) {
    return {
      statusCode: 400,
      code: 'INVALID_PAYMENT_TRANSITION',
      message: `Cannot transition payment status from ${params.currentPaymentStatus} to ${params.nextPaymentStatus}`,
    };
  }

  if (
    params.orderStatus === OrderStatus.CANCELLED &&
    params.nextPaymentStatus === PaymentStatus.PAID
  ) {
    return {
      statusCode: 400,
      code: 'INVALID_PAYMENT_TRANSITION',
      message: 'Cannot mark a cancelled order as PAID',
    };
  }

  return null;
}

export async function updateOrderPaymentStatus(params: {
  restaurantId: string;
  orderId: string;
  staffId: string;
  actorRole: StaffRole;
  input: UpdateOrderPaymentBodyInput;
}): Promise<OrderDetailDto> {
  const txResult = await prisma.$transaction(async (tx) => {
    // Serialize concurrent verification/refund attempts on the same order
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${params.restaurantId}:${params.orderId}`}, 1))`;

    const order = await tx.order.findFirst({
      where: {
        id: params.orderId,
        restaurantId: params.restaurantId,
      },
      include: {
        payments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!order) {
      return { outcome: 'not_found' as const };
    }

    const currentPaymentStatus = order.paymentStatus as PaymentStatus;
    const nextPaymentStatus = params.input.status;
    const latestPayment = order.payments[0];

    const rejection = validatePaymentTransition({
      currentPaymentStatus,
      nextPaymentStatus,
      orderStatus: order.orderStatus as OrderStatus,
      actorRole: params.actorRole,
    });

    if (rejection) {
      await tx.paymentAuditLog.create({
        data: {
          restaurantId: params.restaurantId,
          orderId: order.id,
          paymentId: latestPayment?.id ?? null,
          performedByStaffId: params.staffId,
          performedByRole: params.actorRole,
          attemptedStatus: nextPaymentStatus,
          previousStatus: currentPaymentStatus,
          newStatus: null,
          succeeded: false,
          failureReason: rejection.message,
          transactionReference: params.input.transactionReference ?? null,
          refundReference: params.input.refundReference ?? null,
          note: params.input.note ?? params.input.refundReason ?? null,
        },
      });

      return { outcome: 'rejected' as const, rejection };
    }

    const now = new Date();
    let paymentId: string;

    if (latestPayment) {
      paymentId = latestPayment.id;
      if (nextPaymentStatus === PaymentStatus.REFUNDED) {
        // Preserve original verification metadata (verifiedByStaffId, verifiedAt, transactionReference)
        await tx.payment.update({
          where: { id: latestPayment.id },
          data: {
            status: PaymentStatus.REFUNDED,
            refundReference: params.input.refundReference ?? null,
            refundReason: params.input.refundReason ?? params.input.note ?? null,
            refundedByStaffId: params.staffId,
            refundedAt: now,
          },
        });
      } else if (nextPaymentStatus === PaymentStatus.PAID) {
        await tx.payment.update({
          where: { id: latestPayment.id },
          data: {
            status: PaymentStatus.PAID,
            ...(params.input.transactionReference !== undefined
              ? { transactionReference: params.input.transactionReference }
              : {}),
            verifiedByStaffId: params.staffId,
            verifiedAt: now,
          },
        });
      } else {
        await tx.payment.update({
          where: { id: latestPayment.id },
          data: {
            status: nextPaymentStatus,
            ...(params.input.transactionReference !== undefined
              ? { transactionReference: params.input.transactionReference }
              : {}),
            verifiedByStaffId: null,
            verifiedAt: null,
          },
        });
      }
    } else {
      const createdPayment = await tx.payment.create({
        data: {
          restaurantId: params.restaurantId,
          orderId: order.id,
          paymentMethod: order.paymentMethod,
          amount: order.totalAmount,
          status: nextPaymentStatus,
          transactionReference:
            nextPaymentStatus === PaymentStatus.REFUNDED
              ? null
              : (params.input.transactionReference ?? null),
          verifiedByStaffId: nextPaymentStatus === PaymentStatus.PAID ? params.staffId : null,
          verifiedAt: nextPaymentStatus === PaymentStatus.PAID ? now : null,
          refundReference:
            nextPaymentStatus === PaymentStatus.REFUNDED
              ? (params.input.refundReference ?? null)
              : null,
          refundReason:
            nextPaymentStatus === PaymentStatus.REFUNDED
              ? (params.input.refundReason ?? params.input.note ?? null)
              : null,
          refundedByStaffId: nextPaymentStatus === PaymentStatus.REFUNDED ? params.staffId : null,
          refundedAt: nextPaymentStatus === PaymentStatus.REFUNDED ? now : null,
        },
      });
      paymentId = createdPayment.id;
    }

    const updatedOrder = await tx.order.update({
      where: {
        restaurantId_id: {
          restaurantId: params.restaurantId,
          id: order.id,
        },
      },
      data: {
        paymentStatus: nextPaymentStatus,
      },
      include: ORDER_INCLUDE,
    });

    await tx.paymentAuditLog.create({
      data: {
        restaurantId: params.restaurantId,
        orderId: order.id,
        paymentId,
        performedByStaffId: params.staffId,
        performedByRole: params.actorRole,
        attemptedStatus: nextPaymentStatus,
        previousStatus: currentPaymentStatus,
        newStatus: nextPaymentStatus,
        succeeded: true,
        failureReason: null,
        transactionReference:
          nextPaymentStatus === PaymentStatus.REFUNDED
            ? (latestPayment?.transactionReference ?? null)
            : (params.input.transactionReference ?? latestPayment?.transactionReference ?? null),
        refundReference:
          nextPaymentStatus === PaymentStatus.REFUNDED
            ? (params.input.refundReference ?? null)
            : null,
        note:
          params.input.note ??
          (nextPaymentStatus === PaymentStatus.REFUNDED
            ? (params.input.refundReason ?? null)
            : null),
      },
    });

    return { outcome: 'updated' as const, updatedOrder };
  });

  if (txResult.outcome === 'not_found') {
    throw new AppError('Order not found for this restaurant', 404, 'ORDER_NOT_FOUND');
  }

  if (txResult.outcome === 'rejected') {
    throw new AppError(
      txResult.rejection.message,
      txResult.rejection.statusCode,
      txResult.rejection.code,
    );
  }

  const orderDto = toOrderDetailDto(txResult.updatedOrder as OrderWithRelations);
  emitOrderEvent(SOCKET_EVENTS.PAYMENT_UPDATED, orderDto);
  return orderDto;
}

export async function listPaymentAuditLogsForOrder(
  restaurantId: string,
  orderId: string,
): Promise<PaymentAuditLogDto[]> {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      restaurantId,
    },
    select: { id: true },
  });

  if (!order) {
    throw new AppError('Order not found for this restaurant', 404, 'ORDER_NOT_FOUND');
  }

  const logs = await prisma.paymentAuditLog.findMany({
    where: {
      restaurantId,
      orderId,
    },
    include: {
      performedByStaff: {
        select: { name: true },
      },
    },
    orderBy: [{ createdAt: 'desc' }],
  });

  return logs.map(toPaymentAuditLogDto);
}
