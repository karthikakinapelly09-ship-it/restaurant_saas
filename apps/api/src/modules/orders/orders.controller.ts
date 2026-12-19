import type {
  ApiSuccessResponse,
  CreateOrderResultDto,
  OrderDetailDto,
  PaymentAuditLogDto,
} from '@restaurant-saas/shared';
import type { Request, Response } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import { AppError } from '../../utils/appError.js';
import type {
  CreatePublicOrderBodyInput,
  CreateStaffOrderBodyInput,
  ListOrdersQueryInput,
  UpdateOrderPaymentBodyInput,
  UpdateOrderStatusBodyInput,
} from './orders.schema.js';
import {
  cancelOrder,
  createOrderByQrToken,
  createOrderByStaff,
  getOrderByIdForCustomerQr,
  getOrderByIdForRestaurant,
  listOrdersForRestaurant,
  listPaymentAuditLogsForOrder,
  updateOrderPaymentStatus,
  updateOrderPreparationStatus,
} from './orders.service.js';

function resolveIdempotencyKey(
  req: Request,
  bodyKey: string | undefined,
  required: boolean,
): string | undefined {
  const headerKey = req.header('idempotency-key')?.trim();

  if (headerKey && (headerKey.length < 8 || headerKey.length > 128)) {
    throw new AppError(
      'Idempotency-Key header must be between 8 and 128 characters',
      400,
      'VALIDATION_ERROR',
    );
  }

  if (headerKey && bodyKey && headerKey !== bodyKey) {
    throw new AppError(
      'Conflicting idempotency keys provided in header and body',
      400,
      'VALIDATION_ERROR',
    );
  }

  const resolved = headerKey || bodyKey;
  if (required && !resolved) {
    throw new AppError(
      'Idempotency-Key header or idempotencyKey field is required to submit an order',
      400,
      'IDEMPOTENCY_KEY_REQUIRED',
    );
  }

  return resolved;
}

export async function createPublicOrderHandler(req: Request, res: Response): Promise<void> {
  const qrToken = req.params.qrToken as string;
  const body = req.body as CreatePublicOrderBodyInput;
  const idempotencyKey = resolveIdempotencyKey(req, body.idempotencyKey, true)!;

  const data = await createOrderByQrToken({
    qrToken,
    paymentMethod: body.paymentMethod,
    items: body.items,
    specialInstructions: body.specialInstructions,
    idempotencyKey,
  });

  const payload: ApiSuccessResponse<CreateOrderResultDto> = { success: true, data };
  res.status(data.deduplicated ? 200 : 201).json(payload);
}

function extractCustomerOrderToken(req: Request): string {
  const headerToken = req.header('x-order-token')?.trim();
  if (headerToken) {
    return headerToken;
  }

  const authHeader = req.header('authorization')?.trim();
  if (authHeader) {
    const [scheme, bearerToken] = authHeader.split(' ');
    if (scheme === 'Bearer' && bearerToken) {
      return bearerToken.trim();
    }
  }

  throw new AppError(
    'Customer order access token is required',
    401,
    'CUSTOMER_ORDER_TOKEN_REQUIRED',
  );
}

export async function getPublicOrderHandler(req: Request, res: Response): Promise<void> {
  const qrToken = req.params.qrToken as string;
  const orderId = req.params.orderId as string;
  const customerOrderToken = extractCustomerOrderToken(req);
  const data = await getOrderByIdForCustomerQr(qrToken, orderId, customerOrderToken);
  const payload: ApiSuccessResponse<OrderDetailDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function createStaffOrderHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const body = req.body as CreateStaffOrderBodyInput;
  const idempotencyKey = resolveIdempotencyKey(req, body.idempotencyKey, false);

  const data = await createOrderByStaff({
    restaurantId,
    tableId: body.tableId,
    paymentMethod: body.paymentMethod,
    items: body.items,
    specialInstructions: body.specialInstructions,
    idempotencyKey,
  });

  const payload: ApiSuccessResponse<CreateOrderResultDto> = { success: true, data };
  res.status(data.deduplicated ? 200 : 201).json(payload);
}

export async function listOrdersHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const data = await listOrdersForRestaurant(
    restaurantId,
    req.query as unknown as ListOrdersQueryInput,
  );
  const payload: ApiSuccessResponse<OrderDetailDto[]> = { success: true, data };
  res.status(200).json(payload);
}

export async function getOrderHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const orderId = req.params.orderId as string;
  const data = await getOrderByIdForRestaurant(restaurantId, orderId);
  const payload: ApiSuccessResponse<OrderDetailDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function updateOrderStatusHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId, role } = getAuthContext(req);
  const orderId = req.params.orderId as string;
  const { orderStatus } = req.body as UpdateOrderStatusBodyInput;

  const data = await updateOrderPreparationStatus({
    restaurantId,
    orderId,
    nextStatus: orderStatus,
    actorRole: role,
  });

  const payload: ApiSuccessResponse<OrderDetailDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function cancelOrderHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId, role } = getAuthContext(req);
  const orderId = req.params.orderId as string;

  const data = await cancelOrder({
    restaurantId,
    orderId,
    actorRole: role,
  });

  const payload: ApiSuccessResponse<OrderDetailDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function updateOrderPaymentHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId, staffId, role } = getAuthContext(req);
  const orderId = req.params.orderId as string;
  const input = req.body as UpdateOrderPaymentBodyInput;

  const data = await updateOrderPaymentStatus({
    restaurantId,
    orderId,
    staffId,
    actorRole: role,
    input,
  });

  const payload: ApiSuccessResponse<OrderDetailDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function getOrderPaymentAuditHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const orderId = req.params.orderId as string;
  const data = await listPaymentAuditLogsForOrder(restaurantId, orderId);
  const payload: ApiSuccessResponse<PaymentAuditLogDto[]> = { success: true, data };
  res.status(200).json(payload);
}
