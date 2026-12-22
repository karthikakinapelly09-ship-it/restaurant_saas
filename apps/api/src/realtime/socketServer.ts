import type { Server as HttpServer } from 'node:http';
import {
  type OrderDetailDto,
  type OrderRealtimeEventName,
  type OrderRealtimeEventPayload,
  OrderStatus,
  SOCKET_EVENTS,
  type SocketAckResponse,
  type StaffRole,
  type WaiterRequestDto,
  type WaiterRequestRealtimeEventName,
  type WaiterRequestRealtimeEventPayload,
  WaiterRequestStatus,
} from '@restaurant-saas/shared';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/appError.js';
import { verifyCustomerOrderToken, verifyStaffAccessToken } from '../utils/jwt.js';
import {
  toOrderDetailDto,
  toWaiterRequestDto,
  type OrderWithRelations,
  type WaiterRequestWithRelations,
} from '../utils/mappers.js';

type SocketIdentity =
  | {
      kind: 'staff';
      staffId: string;
      restaurantId: string;
      role: StaffRole;
      email: string;
      name: string;
    }
  | {
      kind: 'customer';
      restaurantId: string;
      tableId: string;
      qrToken: string;
      initialOrderId?: string;
      verifiedOrderToken?: string;
    };

interface SocketData {
  identity: SocketIdentity;
}

type AckCallback<T> = (response: SocketAckResponse<T>) => void;

type ServerToClientEvents = {
  [K in OrderRealtimeEventName]: (payload: OrderRealtimeEventPayload) => void;
} & {
  [K in WaiterRequestRealtimeEventName]: (payload: WaiterRequestRealtimeEventPayload) => void;
};

interface ClientToServerEvents {
  [SOCKET_EVENTS.JOIN_RESTAURANT_ROOM]: (
    payload: { restaurantId: string },
    ack?: AckCallback<{ room: string }>,
  ) => void;
  [SOCKET_EVENTS.JOIN_ORDER_ROOM]: (
    payload: { orderId: string; qrToken?: string; orderToken?: string },
    ack?: AckCallback<{ room: string; order: OrderDetailDto }>,
  ) => void;
  [SOCKET_EVENTS.SYNC_ORDERS]: (
    payload: { since?: string; activeOnly?: boolean },
    ack?: AckCallback<{ orders: OrderDetailDto[]; syncedAt: string }>,
  ) => void;
  [SOCKET_EVENTS.SYNC_ORDER]: (
    payload: { orderId: string; orderToken?: string },
    ack?: AckCallback<{ order: OrderDetailDto; syncedAt: string }>,
  ) => void;
  [SOCKET_EVENTS.SYNC_WAITER_REQUESTS]: (
    payload: { since?: string; activeOnly?: boolean; requestId?: string },
    ack?: AckCallback<{ waiterRequests: WaiterRequestDto[]; syncedAt: string }>,
  ) => void;
}

export type TypedSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

type TypedSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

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

const joinRestaurantSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurantId'),
});

const joinOrderSchema = z.object({
  orderId: z.string().uuid('Invalid orderId'),
  qrToken: z.string().trim().min(16).max(128).optional(),
  orderToken: z.string().trim().min(1).optional(),
});

const syncOrdersSchema = z.object({
  since: z.string().datetime({ offset: true }).optional(),
  activeOnly: z.boolean().optional(),
});

const syncOrderSchema = z.object({
  orderId: z.string().uuid('Invalid orderId'),
  orderToken: z.string().trim().min(1).optional(),
});

const syncWaiterRequestsSchema = z.object({
  since: z.string().datetime({ offset: true }).optional(),
  activeOnly: z.boolean().optional(),
  requestId: z.string().uuid('Invalid waiter request ID').optional(),
});

const WAITER_REQUEST_INCLUDE = {
  restaurant: {
    select: {
      id: true,
      name: true,
    },
  },
  table: {
    select: {
      id: true,
      tableNumber: true,
    },
  },
  acknowledgedByStaff: {
    select: {
      id: true,
      name: true,
      role: true,
    },
  },
  resolvedByStaff: {
    select: {
      id: true,
      name: true,
      role: true,
    },
  },
};

let activeIo: TypedSocketServer | null = null;

export function getRestaurantRoom(restaurantId: string): string {
  return `restaurant:${restaurantId}`;
}

export function getOrderRoom(orderId: string): string {
  return `order:${orderId}`;
}

export function getTableWaiterRoom(restaurantId: string, tableId: string): string {
  return `table_waiter:${restaurantId}:${tableId}`;
}

function sendAck<T>(ack: AckCallback<T> | undefined, response: SocketAckResponse<T>): void {
  if (typeof ack === 'function') {
    ack(response);
  }
}

function extractHandshakeToken(socket: TypedSocket): string | undefined {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim().length > 0) {
    return authToken.trim();
  }

  const header = socket.handshake.headers.authorization;
  if (typeof header === 'string') {
    const [scheme, token] = header.split(' ');
    if (scheme === 'Bearer' && token) {
      return token.trim();
    }
  }

  return undefined;
}

async function authenticateSocketHandshake(socket: TypedSocket): Promise<SocketIdentity> {
  const token = extractHandshakeToken(socket);
  if (token) {
    const payload = verifyStaffAccessToken(token);
    const staff = await prisma.staff.findFirst({
      where: {
        id: payload.sub,
        restaurantId: payload.restaurantId,
      },
      select: {
        id: true,
        restaurantId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        restaurant: {
          select: { isActive: true },
        },
      },
    });

    if (!staff || !staff.isActive || !staff.restaurant.isActive) {
      throw new Error('UNAUTHORIZED');
    }

    return {
      kind: 'staff',
      staffId: staff.id,
      restaurantId: staff.restaurantId,
      role: staff.role as StaffRole,
      email: staff.email,
      name: staff.name,
    };
  }

  const qrTokenRaw = socket.handshake.auth?.qrToken;
  if (typeof qrTokenRaw === 'string' && qrTokenRaw.trim().length >= 16) {
    const qrToken = qrTokenRaw.trim();
    const table = await prisma.table.findUnique({
      where: { qrToken },
      include: {
        restaurant: {
          select: { isActive: true },
        },
      },
    });

    if (!table || !table.isActive || !table.restaurant.isActive) {
      throw new Error('UNAUTHORIZED');
    }

    const orderIdRaw = socket.handshake.auth?.orderId;
    const orderTokenRaw = socket.handshake.auth?.orderToken;

    if (orderIdRaw !== undefined) {
      const parsedOrderId = z.string().uuid().safeParse(orderIdRaw);
      if (!parsedOrderId.success || typeof orderTokenRaw !== 'string' || !orderTokenRaw.trim()) {
        throw new Error('UNAUTHORIZED');
      }

      const tokenPayload = verifyCustomerOrderToken(orderTokenRaw.trim());
      if (
        tokenPayload.sub !== parsedOrderId.data ||
        tokenPayload.restaurantId !== table.restaurantId ||
        tokenPayload.tableId !== table.id
      ) {
        throw new Error('UNAUTHORIZED');
      }

      return {
        kind: 'customer',
        restaurantId: table.restaurantId,
        tableId: table.id,
        qrToken,
        initialOrderId: parsedOrderId.data,
        verifiedOrderToken: orderTokenRaw.trim(),
      };
    }

    return {
      kind: 'customer',
      restaurantId: table.restaurantId,
      tableId: table.id,
      qrToken,
    };
  }

  throw new Error('UNAUTHORIZED');
}

function assertCustomerSocketOrderToken(
  identity: Extract<SocketIdentity, { kind: 'customer' }>,
  orderId: string,
  providedToken: string | undefined,
): void {
  const token = providedToken?.trim();
  if (!token) {
    throw new AppError(
      'Customer order access token is required',
      401,
      'CUSTOMER_ORDER_TOKEN_REQUIRED',
    );
  }

  const payload = verifyCustomerOrderToken(token);
  if (
    payload.sub !== orderId ||
    payload.restaurantId !== identity.restaurantId ||
    payload.tableId !== identity.tableId
  ) {
    throw new AppError('Customer order token does not match this order or table', 403, 'FORBIDDEN');
  }
}

async function findAuthorizedOrder(
  identity: SocketIdentity,
  orderId: string,
): Promise<OrderWithRelations | null> {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      restaurantId: identity.restaurantId,
      ...(identity.kind === 'customer' ? { tableId: identity.tableId } : {}),
    },
    include: ORDER_INCLUDE,
  });

  return order as OrderWithRelations | null;
}

export function initSocketServer(httpServer: HttpServer): TypedSocketServer {
  const io: TypedSocketServer = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_URL,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    void authenticateSocketHandshake(socket)
      .then((identity) => {
        socket.data.identity = identity;
        next();
      })
      .catch(() => {
        next(new Error('UNAUTHORIZED'));
      });
  });

  io.on('connection', (socket) => {
    const identity = socket.data.identity;

    if (identity.kind === 'staff') {
      void socket.join(getRestaurantRoom(identity.restaurantId));
    } else {
      void socket.join(getTableWaiterRoom(identity.restaurantId, identity.tableId));
      if (identity.initialOrderId) {
        void findAuthorizedOrder(identity, identity.initialOrderId).then((order) => {
          if (order) {
            void socket.join(getOrderRoom(order.id));
          }
        });
      }
    }

    socket.on(SOCKET_EVENTS.JOIN_RESTAURANT_ROOM, (rawPayload, ack) => {
      if (identity.kind !== 'staff') {
        sendAck(ack, {
          ok: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Only authenticated restaurant staff can join restaurant rooms',
          },
        });
        return;
      }

      const parsed = joinRestaurantSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid restaurantId' },
        });
        return;
      }

      if (parsed.data.restaurantId !== identity.restaurantId) {
        sendAck(ack, {
          ok: false,
          error: {
            code: 'TENANT_ACCESS_DENIED',
            message: 'Cannot join another restaurant room',
          },
        });
        return;
      }

      const room = getRestaurantRoom(identity.restaurantId);
      void socket.join(room);
      sendAck(ack, { ok: true, data: { room } });
    });

    socket.on(SOCKET_EVENTS.JOIN_ORDER_ROOM, (rawPayload, ack) => {
      const parsed = joinOrderSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid order room payload' },
        });
        return;
      }

      if (identity.kind === 'customer') {
        if (parsed.data.qrToken && parsed.data.qrToken !== identity.qrToken) {
          sendAck(ack, {
            ok: false,
            error: { code: 'FORBIDDEN', message: 'QR token mismatch' },
          });
          return;
        }

        try {
          assertCustomerSocketOrderToken(identity, parsed.data.orderId, parsed.data.orderToken);
        } catch (err) {
          const appErr =
            err instanceof AppError
              ? err
              : new AppError('Unauthorized order room access', 401, 'UNAUTHORIZED');
          sendAck(ack, {
            ok: false,
            error: { code: appErr.code, message: appErr.message },
          });
          return;
        }
      }

      void findAuthorizedOrder(identity, parsed.data.orderId)
        .then((order) => {
          if (!order) {
            sendAck(ack, {
              ok: false,
              error: { code: 'ORDER_NOT_FOUND', message: 'Order not found for this client' },
            });
            return;
          }

          const room = getOrderRoom(order.id);
          void socket.join(room);
          sendAck(ack, {
            ok: true,
            data: { room, order: toOrderDetailDto(order) },
          });
        })
        .catch(() => {
          sendAck(ack, {
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'Failed to join order room' },
          });
        });
    });

    socket.on(SOCKET_EVENTS.SYNC_ORDERS, (rawPayload, ack) => {
      if (identity.kind !== 'staff') {
        sendAck(ack, {
          ok: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Only authenticated restaurant staff can sync restaurant orders',
          },
        });
        return;
      }

      const parsed = syncOrdersSchema.safeParse(rawPayload ?? {});
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid sync_orders payload' },
        });
        return;
      }

      const sinceDate = parsed.data.since ? new Date(parsed.data.since) : undefined;
      void socket.join(getRestaurantRoom(identity.restaurantId));

      void prisma.order
        .findMany({
          where: {
            restaurantId: identity.restaurantId,
            ...(sinceDate ? { updatedAt: { gte: sinceDate } } : {}),
            ...(parsed.data.activeOnly
              ? { orderStatus: { notIn: [OrderStatus.SERVED, OrderStatus.CANCELLED] } }
              : {}),
          },
          include: ORDER_INCLUDE,
          orderBy: { updatedAt: 'asc' },
          take: 100,
        })
        .then((orders) => {
          sendAck(ack, {
            ok: true,
            data: {
              orders: orders.map((order) => toOrderDetailDto(order as OrderWithRelations)),
              syncedAt: new Date().toISOString(),
            },
          });
        })
        .catch(() => {
          sendAck(ack, {
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'Failed to synchronize orders' },
          });
        });
    });

    socket.on(SOCKET_EVENTS.SYNC_ORDER, (rawPayload, ack) => {
      const parsed = syncOrderSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid sync_order payload' },
        });
        return;
      }

      if (identity.kind === 'customer') {
        const tokenToVerify =
          parsed.data.orderToken ??
          (identity.initialOrderId === parsed.data.orderId
            ? identity.verifiedOrderToken
            : undefined);

        try {
          assertCustomerSocketOrderToken(identity, parsed.data.orderId, tokenToVerify);
        } catch (err) {
          const appErr =
            err instanceof AppError
              ? err
              : new AppError('Unauthorized order sync', 401, 'UNAUTHORIZED');
          sendAck(ack, {
            ok: false,
            error: { code: appErr.code, message: appErr.message },
          });
          return;
        }
      }

      void findAuthorizedOrder(identity, parsed.data.orderId)
        .then((order) => {
          if (!order) {
            sendAck(ack, {
              ok: false,
              error: { code: 'ORDER_NOT_FOUND', message: 'Order not found for this client' },
            });
            return;
          }

          void socket.join(getOrderRoom(order.id));
          sendAck(ack, {
            ok: true,
            data: {
              order: toOrderDetailDto(order),
              syncedAt: new Date().toISOString(),
            },
          });
        })
        .catch(() => {
          sendAck(ack, {
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'Failed to synchronize order' },
          });
        });
    });

    socket.on(SOCKET_EVENTS.SYNC_WAITER_REQUESTS, (rawPayload, ack) => {
      const parsed = syncWaiterRequestsSchema.safeParse(rawPayload ?? {});
      if (!parsed.success) {
        sendAck(ack, {
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid sync_waiter_requests payload' },
        });
        return;
      }

      if (identity.kind === 'customer') {
        void socket.join(getTableWaiterRoom(identity.restaurantId, identity.tableId));
        void prisma.waiterRequest
          .findMany({
            where: {
              restaurantId: identity.restaurantId,
              tableId: identity.tableId,
              ...(parsed.data.requestId
                ? { id: parsed.data.requestId }
                : {
                    status: {
                      in: [WaiterRequestStatus.PENDING, WaiterRequestStatus.ACKNOWLEDGED],
                    },
                  }),
            },
            include: WAITER_REQUEST_INCLUDE,
            orderBy: { requestedAt: 'desc' },
            take: 1,
          })
          .then((requests) => {
            sendAck(ack, {
              ok: true,
              data: {
                waiterRequests: requests.map((req) =>
                  toWaiterRequestDto(req as WaiterRequestWithRelations),
                ),
                syncedAt: new Date().toISOString(),
              },
            });
          })
          .catch(() => {
            sendAck(ack, {
              ok: false,
              error: { code: 'INTERNAL_ERROR', message: 'Failed to synchronize waiter request' },
            });
          });
        return;
      }

      const sinceDate = parsed.data.since ? new Date(parsed.data.since) : undefined;
      void socket.join(getRestaurantRoom(identity.restaurantId));

      void prisma.waiterRequest
        .findMany({
          where: {
            restaurantId: identity.restaurantId,
            ...(sinceDate ? { updatedAt: { gte: sinceDate } } : {}),
            ...(parsed.data.activeOnly
              ? {
                  status: {
                    in: [WaiterRequestStatus.PENDING, WaiterRequestStatus.ACKNOWLEDGED],
                  },
                }
              : {}),
          },
          include: WAITER_REQUEST_INCLUDE,
          orderBy: { requestedAt: 'desc' },
          take: 100,
        })
        .then((requests) => {
          sendAck(ack, {
            ok: true,
            data: {
              waiterRequests: requests.map((req) =>
                toWaiterRequestDto(req as WaiterRequestWithRelations),
              ),
              syncedAt: new Date().toISOString(),
            },
          });
        })
        .catch(() => {
          sendAck(ack, {
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'Failed to synchronize waiter requests' },
          });
        });
    });
  });

  activeIo = io;
  return io;
}

export function emitOrderEvent(event: OrderRealtimeEventName, order: OrderDetailDto): void {
  if (!activeIo) {
    return;
  }

  const payload: OrderRealtimeEventPayload = {
    event,
    restaurantId: order.restaurantId,
    order,
    emittedAt: new Date().toISOString(),
  };

  activeIo
    .to(getRestaurantRoom(order.restaurantId))
    .to(getOrderRoom(order.id))
    .emit(event, payload);
}

export function emitWaiterRequestEvent(
  event: WaiterRequestRealtimeEventName,
  waiterRequest: WaiterRequestDto,
): void {
  if (!activeIo) {
    return;
  }

  const payload: WaiterRequestRealtimeEventPayload = {
    event,
    restaurantId: waiterRequest.restaurantId,
    waiterRequest,
    emittedAt: new Date().toISOString(),
  };

  activeIo
    .to(getRestaurantRoom(waiterRequest.restaurantId))
    .to(getTableWaiterRoom(waiterRequest.restaurantId, waiterRequest.tableId))
    .emit(event, payload);
}

export async function closeSocketServer(): Promise<void> {
  if (!activeIo) {
    return;
  }

  const ioToClose = activeIo;
  activeIo = null;
  await new Promise<void>((resolve) => {
    ioToClose.close(() => resolve());
  });
}
