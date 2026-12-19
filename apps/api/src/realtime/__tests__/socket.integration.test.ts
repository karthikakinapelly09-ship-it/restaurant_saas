import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  SOCKET_EVENTS,
  type OrderDetailDto,
  type OrderRealtimeEventPayload,
  type SocketAckResponse,
} from '@restaurant-saas/shared';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { prisma } from '../../config/prisma.js';
import { closeSocketServer, initSocketServer } from '../socketServer.js';

const SEED_DEV_PASSWORD = 'DevPassword123!';

async function loginAs(baseUrl: string, restaurantSlug: string, email: string): Promise<string> {
  const res = await request(baseUrl).post('/api/auth/login').send({
    restaurantSlug,
    email,
    password: SEED_DEV_PASSWORD,
  });
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
}

function connectSocket(baseUrl: string, auth: Record<string, unknown>): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const client = ioClient(baseUrl, {
      auth,
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });

    const onConnect = () => {
      cleanup();
      resolve(client);
    };

    const onError = (err: Error) => {
      cleanup();
      client.close();
      reject(err);
    };

    const cleanup = () => {
      client.off('connect', onConnect);
      client.off('connect_error', onError);
    };

    client.on('connect', onConnect);
    client.on('connect_error', onError);
  });
}

function waitForEvent(
  socket: ClientSocket,
  eventName: string,
  timeoutMs = 5000,
): Promise<OrderRealtimeEventPayload> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`Timed out waiting for socket event "${eventName}"`));
    }, timeoutMs);

    const handler = (payload: OrderRealtimeEventPayload) => {
      clearTimeout(timer);
      socket.off(eventName, handler);
      resolve(payload);
    };

    socket.on(eventName, handler);
  });
}

function emitWithAck<T>(
  socket: ClientSocket,
  eventName: string,
  payload: unknown,
): Promise<SocketAckResponse<T>> {
  return new Promise((resolve) => {
    socket.emit(eventName, payload, (response: SocketAckResponse<T>) => {
      resolve(response);
    });
  });
}

describe('Milestone 2.4 — Socket.IO Real-Time Communication & Isolation', () => {
  let httpServer: http.Server;
  let baseUrl = '';

  let bistroId = '';
  let spiceId = '';
  let bistroTable1Qr = '';
  let bistroTable2Qr = '';
  let spiceTable1Qr = '';
  let bistroChaiId = '';

  let bistroOwnerToken = '';
  let bistroKitchenToken = '';
  let spiceOwnerToken = '';

  const createdOrderIds: string[] = [];
  const activeSockets: ClientSocket[] = [];

  function trackSocket(client: ClientSocket): ClientSocket {
    activeSockets.push(client);
    return client;
  }

  beforeAll(async () => {
    const app = createApp();
    httpServer = http.createServer(app);
    initSocketServer(httpServer);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });

    const address = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    bistroOwnerToken = await loginAs(baseUrl, 'bistro-gusto', 'owner@bistrogusto.example.com');
    bistroKitchenToken = await loginAs(baseUrl, 'bistro-gusto', 'kitchen@bistrogusto.example.com');
    spiceOwnerToken = await loginAs(baseUrl, 'spice-villa', 'owner@spicevilla.example.com');

    const bistro = await prisma.restaurant.findUniqueOrThrow({
      where: { slug: 'bistro-gusto' },
      include: {
        tables: { orderBy: { tableNumber: 'asc' } },
        menuItems: true,
      },
    });
    const spice = await prisma.restaurant.findUniqueOrThrow({
      where: { slug: 'spice-villa' },
      include: {
        tables: { orderBy: { tableNumber: 'asc' } },
      },
    });

    bistroId = bistro.id;
    spiceId = spice.id;
    bistroTable1Qr = bistro.tables[0]!.qrToken;
    bistroTable2Qr = bistro.tables[1]!.qrToken;
    spiceTable1Qr = spice.tables[0]!.qrToken;
    bistroChaiId = bistro.menuItems.find((i) => i.name === 'Masala Chai')!.id;
  });

  afterAll(async () => {
    for (const s of activeSockets) {
      if (s.connected) {
        s.disconnect();
      }
    }
    await closeSocketServer();
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
    if (createdOrderIds.length > 0) {
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    await prisma.$disconnect();
  });

  it('rejects unauthenticated or invalid Socket.IO handshakes', async () => {
    await expect(connectSocket(baseUrl, {})).rejects.toThrow('UNAUTHORIZED');
    await expect(connectSocket(baseUrl, { token: 'invalid.jwt.token' })).rejects.toThrow(
      'UNAUTHORIZED',
    );
    await expect(
      connectSocket(baseUrl, { qrToken: 'nonexistent-qr-token-1234567890' }),
    ).rejects.toThrow('UNAUTHORIZED');
  });

  it('enforces restaurant and order room authorization boundaries', async () => {
    const bistroStaff = trackSocket(await connectSocket(baseUrl, { token: bistroOwnerToken }));
    const spiceCustomer = trackSocket(await connectSocket(baseUrl, { qrToken: spiceTable1Qr }));
    const bistroTable2Customer = trackSocket(
      await connectSocket(baseUrl, { qrToken: bistroTable2Qr }),
    );

    // Bistro staff cannot join Spice Villa's restaurant room
    const crossRoomAck = await emitWithAck<{ room: string }>(
      bistroStaff,
      SOCKET_EVENTS.JOIN_RESTAURANT_ROOM,
      { restaurantId: spiceId },
    );
    expect(crossRoomAck.ok).toBe(false);
    if (!crossRoomAck.ok) {
      expect(crossRoomAck.error.code).toBe('TENANT_ACCESS_DENIED');
    }

    // Bistro staff can join own restaurant room
    const ownRoomAck = await emitWithAck<{ room: string }>(
      bistroStaff,
      SOCKET_EVENTS.JOIN_RESTAURANT_ROOM,
      { restaurantId: bistroId },
    );
    expect(ownRoomAck.ok).toBe(true);

    // Customer cannot join any restaurant room
    const customerJoinRestaurant = await emitWithAck<{ room: string }>(
      spiceCustomer,
      SOCKET_EVENTS.JOIN_RESTAURANT_ROOM,
      { restaurantId: spiceId },
    );
    expect(customerJoinRestaurant.ok).toBe(false);
    if (!customerJoinRestaurant.ok) {
      expect(customerJoinRestaurant.error.code).toBe('FORBIDDEN');
    }

    // Create an order on Bistro Table 1
    const orderRes = await request(baseUrl)
      .post(`/api/public/qr/${bistroTable1Qr}/orders`)
      .set('Idempotency-Key', `sock-auth-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.PAY_AT_COUNTER,
        items: [{ menuItemId: bistroChaiId, quantity: 1 }],
      });
    expect(orderRes.status).toBe(201);
    const table1OrderId = orderRes.body.data.order.id as string;
    const table1OrderToken = orderRes.body.data.customerOrderToken as string;
    createdOrderIds.push(table1OrderId);

    // Table 2 customer (same restaurant) cannot join Table 1's order room even with Table 1's order token
    const table2Join = await emitWithAck<{ room: string; order: OrderDetailDto }>(
      bistroTable2Customer,
      SOCKET_EVENTS.JOIN_ORDER_ROOM,
      { orderId: table1OrderId, orderToken: table1OrderToken },
    );
    expect(table2Join.ok).toBe(false);

    // Spice Villa customer cannot join Bistro Table 1's order room
    const crossTenantJoin = await emitWithAck<{ room: string; order: OrderDetailDto }>(
      spiceCustomer,
      SOCKET_EVENTS.JOIN_ORDER_ROOM,
      { orderId: table1OrderId, orderToken: table1OrderToken },
    );
    expect(crossTenantJoin.ok).toBe(false);
  });

  it('delivers all 7 real-time order events only to the owning restaurant and customer order room', async () => {
    const bistroKitchen = trackSocket(await connectSocket(baseUrl, { token: bistroKitchenToken }));
    const spiceOwner = trackSocket(await connectSocket(baseUrl, { token: spiceOwnerToken }));
    const bistroCustomer1 = trackSocket(await connectSocket(baseUrl, { qrToken: bistroTable1Qr }));
    const bistroCustomer2 = trackSocket(await connectSocket(baseUrl, { qrToken: bistroTable2Qr }));

    const spiceReceived: string[] = [];
    const customer2Received: string[] = [];
    const allEvents = [
      SOCKET_EVENTS.NEW_ORDER,
      SOCKET_EVENTS.ORDER_ACCEPTED,
      SOCKET_EVENTS.ORDER_PREPARING,
      SOCKET_EVENTS.ORDER_READY,
      SOCKET_EVENTS.ORDER_SERVED,
      SOCKET_EVENTS.ORDER_CANCELLED,
      SOCKET_EVENTS.PAYMENT_UPDATED,
    ];

    for (const evt of allEvents) {
      spiceOwner.on(evt, () => spiceReceived.push(evt));
      bistroCustomer2.on(evt, () => customer2Received.push(evt));
    }

    // Create Table 2 order so Customer 2 is actively watching its own order
    const order2Res = await request(baseUrl)
      .post(`/api/public/qr/${bistroTable2Qr}/orders`)
      .set('Idempotency-Key', `sock-t2-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.PAY_AT_COUNTER,
        items: [{ menuItemId: bistroChaiId, quantity: 1 }],
      });
    const order2Id = order2Res.body.data.order.id as string;
    const order2Token = order2Res.body.data.customerOrderToken as string;
    createdOrderIds.push(order2Id);

    await emitWithAck(bistroCustomer2, SOCKET_EVENTS.JOIN_ORDER_ROOM, {
      orderId: order2Id,
      orderToken: order2Token,
    });
    customer2Received.length = 0;

    // 1. new_order emitted on creation -> bistroKitchen receives it
    const newOrderPromise = waitForEvent(bistroKitchen, SOCKET_EVENTS.NEW_ORDER);
    const order1Res = await request(baseUrl)
      .post(`/api/public/qr/${bistroTable1Qr}/orders`)
      .set('Idempotency-Key', `sock-t1-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.PAY_AT_COUNTER,
        items: [{ menuItemId: bistroChaiId, quantity: 2 }],
      });
    expect(order1Res.status).toBe(201);
    const order1Id = order1Res.body.data.order.id as string;
    const order1Token = order1Res.body.data.customerOrderToken as string;
    createdOrderIds.push(order1Id);

    const newOrderEvent = await newOrderPromise;
    expect(newOrderEvent.order.id).toBe(order1Id);
    expect(newOrderEvent.restaurantId).toBe(bistroId);

    // Customer 1 joins their own order room using ephemeral customerOrderToken
    const joinAck = await emitWithAck<{ room: string; order: OrderDetailDto }>(
      bistroCustomer1,
      SOCKET_EVENTS.JOIN_ORDER_ROOM,
      { orderId: order1Id, orderToken: order1Token },
    );
    expect(joinAck.ok).toBe(true);

    // 2-5. order_accepted -> order_preparing -> order_ready -> order_served
    const lifecycleSteps = [
      { status: OrderStatus.ACCEPTED, event: SOCKET_EVENTS.ORDER_ACCEPTED },
      { status: OrderStatus.PREPARING, event: SOCKET_EVENTS.ORDER_PREPARING },
      { status: OrderStatus.READY, event: SOCKET_EVENTS.ORDER_READY },
      { status: OrderStatus.SERVED, event: SOCKET_EVENTS.ORDER_SERVED },
    ];

    for (const step of lifecycleSteps) {
      const kitchenEvt = waitForEvent(bistroKitchen, step.event);
      const custEvt = waitForEvent(bistroCustomer1, step.event);

      const patchRes = await request(baseUrl)
        .patch(`/api/orders/${order1Id}/status`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ orderStatus: step.status });
      expect(patchRes.status).toBe(200);

      const [kPayload, cPayload] = await Promise.all([kitchenEvt, custEvt]);
      expect(kPayload.order.orderStatus).toBe(step.status);
      expect(cPayload.order.orderStatus).toBe(step.status);
    }

    // 6. payment_updated
    const kitchenPayEvt = waitForEvent(bistroKitchen, SOCKET_EVENTS.PAYMENT_UPDATED);
    const custPayEvt = waitForEvent(bistroCustomer1, SOCKET_EVENTS.PAYMENT_UPDATED);

    const payRes = await request(baseUrl)
      .patch(`/api/orders/${order1Id}/payment`)
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({ status: PaymentStatus.PAID, transactionReference: 'SOCK-PAY-1' });
    expect(payRes.status).toBe(200);

    const [kPay, cPay] = await Promise.all([kitchenPayEvt, custPayEvt]);
    expect(kPay.order.paymentStatus).toBe(PaymentStatus.PAID);
    expect(cPay.order.paymentStatus).toBe(PaymentStatus.PAID);

    // 7. order_cancelled (using a fresh order)
    const cancelTargetRes = await request(baseUrl)
      .post(`/api/public/qr/${bistroTable1Qr}/orders`)
      .set('Idempotency-Key', `sock-cancel-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.PAY_AT_COUNTER,
        items: [{ menuItemId: bistroChaiId, quantity: 1 }],
      });
    const cancelOrderId = cancelTargetRes.body.data.order.id as string;
    const cancelOrderToken = cancelTargetRes.body.data.customerOrderToken as string;
    createdOrderIds.push(cancelOrderId);

    await emitWithAck(bistroCustomer1, SOCKET_EVENTS.JOIN_ORDER_ROOM, {
      orderId: cancelOrderId,
      orderToken: cancelOrderToken,
    });
    const kitchenCancelEvt = waitForEvent(bistroKitchen, SOCKET_EVENTS.ORDER_CANCELLED);
    const custCancelEvt = waitForEvent(bistroCustomer1, SOCKET_EVENTS.ORDER_CANCELLED);

    const cancelRes = await request(baseUrl)
      .post(`/api/orders/${cancelOrderId}/cancel`)
      .set('Authorization', `Bearer ${bistroOwnerToken}`);
    expect(cancelRes.status).toBe(200);

    const [kCancel, cCancel] = await Promise.all([kitchenCancelEvt, custCancelEvt]);
    expect(kCancel.order.orderStatus).toBe(OrderStatus.CANCELLED);
    expect(cCancel.order.orderStatus).toBe(OrderStatus.CANCELLED);

    // Small settle delay to ensure no leaked events arrived on Spice Villa or Customer 2
    await new Promise((r) => setTimeout(r, 100));
    expect(spiceReceived).toEqual([]);
    expect(customer2Received).toEqual([]);
  });

  it('supports reconnection and order resynchronization for both staff and customers', async () => {
    const createRes = await request(baseUrl)
      .post(`/api/public/qr/${bistroTable1Qr}/orders`)
      .set('Idempotency-Key', `sock-resync-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.PAY_AT_COUNTER,
        items: [{ menuItemId: bistroChaiId, quantity: 1 }],
      });
    expect(createRes.status).toBe(201);
    const orderId = createRes.body.data.order.id as string;
    const orderToken = createRes.body.data.customerOrderToken as string;
    createdOrderIds.push(orderId);

    const disconnectedAt = new Date().toISOString();

    // Connect staff and customer, then disconnect both
    const staffBefore = await connectSocket(baseUrl, { token: bistroKitchenToken });
    const customerBefore = await connectSocket(baseUrl, {
      qrToken: bistroTable1Qr,
      orderId,
      orderToken,
    });
    staffBefore.disconnect();
    customerBefore.disconnect();

    // While clients are offline, order advances NEW -> ACCEPTED -> PREPARING and payment is PAID
    await request(baseUrl)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({ orderStatus: OrderStatus.ACCEPTED });
    await request(baseUrl)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({ orderStatus: OrderStatus.PREPARING });
    await request(baseUrl)
      .patch(`/api/orders/${orderId}/payment`)
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({ status: PaymentStatus.PAID });

    // Reconnect staff and run sync_orders
    const staffAfter = trackSocket(await connectSocket(baseUrl, { token: bistroKitchenToken }));
    const staffSync = await emitWithAck<{ orders: OrderDetailDto[]; syncedAt: string }>(
      staffAfter,
      SOCKET_EVENTS.SYNC_ORDERS,
      { since: disconnectedAt, activeOnly: true },
    );
    expect(staffSync.ok).toBe(true);
    if (staffSync.ok) {
      const syncedOrder = staffSync.data.orders.find((o) => o.id === orderId);
      expect(syncedOrder).toBeDefined();
      expect(syncedOrder?.orderStatus).toBe(OrderStatus.PREPARING);
      expect(syncedOrder?.paymentStatus).toBe(PaymentStatus.PAID);
      expect(staffSync.data.orders.every((o) => o.restaurantId === bistroId)).toBe(true);
    }

    // Reconnect customer passing orderId & orderToken in handshake.auth (auto-rejoin) and call sync_order
    const customerAfter = trackSocket(
      await connectSocket(baseUrl, { qrToken: bistroTable1Qr, orderId, orderToken }),
    );
    const customerSync = await emitWithAck<{ order: OrderDetailDto; syncedAt: string }>(
      customerAfter,
      SOCKET_EVENTS.SYNC_ORDER,
      { orderId },
    );
    expect(customerSync.ok).toBe(true);
    if (customerSync.ok) {
      expect(customerSync.data.order.id).toBe(orderId);
      expect(customerSync.data.order.orderStatus).toBe(OrderStatus.PREPARING);
      expect(customerSync.data.order.paymentStatus).toBe(PaymentStatus.PAID);
    }

    // Customer cannot call staff-only sync_orders
    const forbiddenSync = await emitWithAck(customerAfter, SOCKET_EVENTS.SYNC_ORDERS, {});
    expect(forbiddenSync.ok).toBe(false);

    // Subsequent live event still arrives after reconnection!
    const readyPromise = waitForEvent(customerAfter, SOCKET_EVENTS.ORDER_READY);
    await request(baseUrl)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({ orderStatus: OrderStatus.READY });
    const readyPayload = await readyPromise;
    expect(readyPayload.order.orderStatus).toBe(OrderStatus.READY);
  });
});
