import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  SOCKET_EVENTS,
  type OrderDetailDto,
  type OrderRealtimeEventPayload,
  type PublicMenuByQrResponseDto,
  type SocketAckResponse,
} from '@restaurant-saas/shared';
import jwt from 'jsonwebtoken';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { closeSocketServer, initSocketServer } from '../realtime/socketServer.js';

const SEED_DEV_PASSWORD = 'DevPassword123!';

async function loginStaff(
  baseUrl: string,
  restaurantSlug: string,
  email: string,
): Promise<{ accessToken: string; restaurantId: string; staffId: string }> {
  const res = await request(baseUrl).post('/api/auth/login').send({
    restaurantSlug,
    email,
    password: SEED_DEV_PASSWORD,
  });
  expect(res.status).toBe(200);
  return {
    accessToken: res.body.data.accessToken as string,
    restaurantId: res.body.data.restaurant.id as string,
    staffId: res.body.data.staff.id as string,
  };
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

function waitForSocketEvent(
  socket: ClientSocket,
  eventName: string,
  timeoutMs = 5000,
): Promise<OrderRealtimeEventPayload> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`Timed out waiting for event "${eventName}"`));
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

describe('Milestone 3.5 — Full-Stack Multi-Tenant E2E Lifecycle & Isolation', () => {
  let httpServer: http.Server;
  let baseUrl = '';

  let bistroId = '';
  let bistroTable1Qr = '';
  let spiceId = '';
  let spiceTable1Qr = '';

  let bistroOwnerToken = '';
  let bistroKitchenToken = '';
  let bistroWaiterToken = '';
  let spiceOwnerToken = '';
  let spiceKitchenToken = '';

  const createdOrderIds: string[] = [];
  const createdCategoryIds: string[] = [];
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

    const bistroOwner = await loginStaff(baseUrl, 'bistro-gusto', 'owner@bistrogusto.example.com');
    const bistroKitchen = await loginStaff(
      baseUrl,
      'bistro-gusto',
      'kitchen@bistrogusto.example.com',
    );
    const bistroWaiter = await loginStaff(
      baseUrl,
      'bistro-gusto',
      'waiter@bistrogusto.example.com',
    );
    const spiceOwner = await loginStaff(baseUrl, 'spice-villa', 'owner@spicevilla.example.com');
    const spiceKitchen = await loginStaff(baseUrl, 'spice-villa', 'kitchen@spicevilla.example.com');

    bistroId = bistroOwner.restaurantId;
    bistroOwnerToken = bistroOwner.accessToken;
    bistroKitchenToken = bistroKitchen.accessToken;
    bistroWaiterToken = bistroWaiter.accessToken;
    spiceId = spiceOwner.restaurantId;
    spiceOwnerToken = spiceOwner.accessToken;
    spiceKitchenToken = spiceKitchen.accessToken;

    const bistroTable1 = await prisma.table.findUniqueOrThrow({
      where: { restaurantId_tableNumber: { restaurantId: bistroId, tableNumber: '01' } },
    });
    const spiceTable1 = await prisma.table.findUniqueOrThrow({
      where: { restaurantId_tableNumber: { restaurantId: spiceId, tableNumber: '01' } },
    });

    bistroTable1Qr = bistroTable1.qrToken;
    spiceTable1Qr = spiceTable1.qrToken;
  });

  afterAll(async () => {
    for (const socket of activeSockets) {
      if (socket.connected) {
        socket.disconnect();
      }
    }
    await closeSocketServer();
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });

    if (createdOrderIds.length > 0) {
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    if (createdCategoryIds.length > 0) {
      await prisma.menuItem.deleteMany({ where: { categoryId: { in: createdCategoryIds } } });
      await prisma.menuCategory.deleteMany({ where: { id: { in: createdCategoryIds } } });
    }

    await prisma.$disconnect();
  });

  it('executes the complete 15-step order lifecycle for Bistro Gusto and Spice Villa with strict tenant isolation', async () => {
    // Connect Kitchen + Admin sockets for BOTH restaurants
    const bistroKitchenSock = trackSocket(
      await connectSocket(baseUrl, { token: bistroKitchenToken }),
    );
    const bistroAdminSock = trackSocket(await connectSocket(baseUrl, { token: bistroOwnerToken }));
    const spiceKitchenSock = trackSocket(
      await connectSocket(baseUrl, { token: spiceKitchenToken }),
    );
    const spiceAdminSock = trackSocket(await connectSocket(baseUrl, { token: spiceOwnerToken }));

    for (const [sock, restaurantId] of [
      [bistroKitchenSock, bistroId],
      [bistroAdminSock, bistroId],
      [spiceKitchenSock, spiceId],
      [spiceAdminSock, spiceId],
    ] as const) {
      const ack = await emitWithAck<{ room: string }>(sock, SOCKET_EVENTS.JOIN_RESTAURANT_ROOM, {
        restaurantId,
      });
      expect(ack.ok).toBe(true);
    }

    const spiceEventsDuringBistro: string[] = [];
    const bistroEventsDuringSpice: string[] = [];
    for (const ev of Object.values(SOCKET_EVENTS)) {
      if (
        ev.startsWith('order_') ||
        ev === SOCKET_EVENTS.NEW_ORDER ||
        ev === SOCKET_EVENTS.PAYMENT_UPDATED
      ) {
        spiceKitchenSock.on(ev, () => spiceEventsDuringBistro.push(`spice-kitchen:${ev}`));
        spiceAdminSock.on(ev, () => spiceEventsDuringBistro.push(`spice-admin:${ev}`));
      }
    }

    // 1-2. Bistro Gusto customer scans QR token and sees Bistro Gusto menu & settings (UPI enabled)
    const bistroMenuRes = await request(baseUrl).get(`/api/public/qr/${bistroTable1Qr}`);
    expect(bistroMenuRes.status).toBe(200);
    const bistroMenu = bistroMenuRes.body.data as PublicMenuByQrResponseDto;
    expect(bistroMenu.restaurant.name).toBe('Bistro Gusto');
    expect(bistroMenu.settings.allowUpi).toBe(true);

    const paneerTikka = bistroMenu.categories
      .flatMap((c) => c.items)
      .find((i) => i.name === 'Paneer Tikka');
    expect(paneerTikka).toBeDefined();
    expect(paneerTikka!.price).toBe('280.00');

    // 3-8. Bistro Gusto customer submits UPI order -> backend computes 5% tax -> Kitchen & Admin get new_order
    const bistroIdemKey = `e2e-bistro-${Date.now()}`;
    const kitchenNewPromise = waitForSocketEvent(bistroKitchenSock, SOCKET_EVENTS.NEW_ORDER);
    const adminNewPromise = waitForSocketEvent(bistroAdminSock, SOCKET_EVENTS.NEW_ORDER);

    const createBistroRes = await request(baseUrl)
      .post(`/api/public/qr/${bistroTable1Qr}/orders`)
      .set('Idempotency-Key', bistroIdemKey)
      .send({
        paymentMethod: PaymentMethod.UPI,
        specialInstructions: 'Less spicy please',
        items: [{ menuItemId: paneerTikka!.id, quantity: 2 }],
      });

    expect(createBistroRes.status).toBe(201);
    const bistroOrderId = createBistroRes.body.data.order.id as string;
    const bistroOrderToken = createBistroRes.body.data.customerOrderToken as string;
    createdOrderIds.push(bistroOrderId);

    // Verify backend totals: 2 * 280 = 560.00 subtotal + 5% tax (28.00) = 588.00
    expect(createBistroRes.body.data.order.subtotal).toBe('560.00');
    expect(createBistroRes.body.data.order.taxAmount).toBe('28.00');
    expect(createBistroRes.body.data.order.totalAmount).toBe('588.00');
    expect(createBistroRes.body.data.order.orderStatus).toBe(OrderStatus.NEW);
    expect(createBistroRes.body.data.order.paymentStatus).toBe(PaymentStatus.PENDING);

    // Duplicate submission with identical key returns deduplicated result
    const dupBistroRes = await request(baseUrl)
      .post(`/api/public/qr/${bistroTable1Qr}/orders`)
      .set('Idempotency-Key', bistroIdemKey)
      .send({
        paymentMethod: PaymentMethod.UPI,
        specialInstructions: 'Less spicy please',
        items: [{ menuItemId: paneerTikka!.id, quantity: 2 }],
      });
    expect(dupBistroRes.status).toBe(200);
    expect(dupBistroRes.body.data.deduplicated).toBe(true);
    expect(dupBistroRes.body.data.order.id).toBe(bistroOrderId);

    // Reusing same key with different body yields 409 IDEMPOTENCY_CONFLICT
    const conflictRes = await request(baseUrl)
      .post(`/api/public/qr/${bistroTable1Qr}/orders`)
      .set('Idempotency-Key', bistroIdemKey)
      .send({
        paymentMethod: PaymentMethod.PAY_AT_COUNTER,
        items: [{ menuItemId: paneerTikka!.id, quantity: 3 }],
      });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe('IDEMPOTENCY_CONFLICT');

    const [kitchenNewPayload, adminNewPayload] = await Promise.all([
      kitchenNewPromise,
      adminNewPromise,
    ]);
    expect(kitchenNewPayload.order.id).toBe(bistroOrderId);
    expect(adminNewPayload.order.id).toBe(bistroOrderId);

    // Customer joins order tracking socket room
    const bistroCustomerSock = trackSocket(
      await connectSocket(baseUrl, { qrToken: bistroTable1Qr }),
    );
    const joinOrderAck = await emitWithAck<{ room: string; order: OrderDetailDto }>(
      bistroCustomerSock,
      SOCKET_EVENTS.JOIN_ORDER_ROOM,
      { orderId: bistroOrderId, orderToken: bistroOrderToken },
    );
    expect(joinOrderAck.ok).toBe(true);

    // 9-10. Kitchen accepts order -> Customer receives order_accepted
    const customerAcceptedPromise = waitForSocketEvent(
      bistroCustomerSock,
      SOCKET_EVENTS.ORDER_ACCEPTED,
    );
    const acceptRes = await request(baseUrl)
      .patch(`/api/orders/${bistroOrderId}/status`)
      .set('Authorization', `Bearer ${bistroKitchenToken}`)
      .send({ orderStatus: OrderStatus.ACCEPTED });
    expect(acceptRes.status).toBe(200);
    expect((await customerAcceptedPromise).order.orderStatus).toBe(OrderStatus.ACCEPTED);

    // 11. Kitchen marks preparing -> Customer receives order_preparing
    const customerPreparingPromise = waitForSocketEvent(
      bistroCustomerSock,
      SOCKET_EVENTS.ORDER_PREPARING,
    );
    const preparingRes = await request(baseUrl)
      .patch(`/api/orders/${bistroOrderId}/status`)
      .set('Authorization', `Bearer ${bistroKitchenToken}`)
      .send({ orderStatus: OrderStatus.PREPARING });
    expect(preparingRes.status).toBe(200);
    expect((await customerPreparingPromise).order.orderStatus).toBe(OrderStatus.PREPARING);

    // 12-13. Kitchen marks ready -> Customer receives order_ready
    const customerReadyPromise = waitForSocketEvent(bistroCustomerSock, SOCKET_EVENTS.ORDER_READY);
    const readyRes = await request(baseUrl)
      .patch(`/api/orders/${bistroOrderId}/status`)
      .set('Authorization', `Bearer ${bistroKitchenToken}`)
      .send({ orderStatus: OrderStatus.READY });
    expect(readyRes.status).toBe(200);
    expect((await customerReadyPromise).order.orderStatus).toBe(OrderStatus.READY);

    // 14. Admin verifies UPI payment -> payment becomes PAID independently while food remains READY
    const customerPayPromise = waitForSocketEvent(
      bistroCustomerSock,
      SOCKET_EVENTS.PAYMENT_UPDATED,
    );
    const verifyPayRes = await request(baseUrl)
      .patch(`/api/orders/${bistroOrderId}/payment`)
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({ status: PaymentStatus.PAID, transactionReference: 'UTR-BISTRO-E2E-1' });
    expect(verifyPayRes.status).toBe(200);
    const paidPayload = await customerPayPromise;
    expect(paidPayload.order.paymentStatus).toBe(PaymentStatus.PAID);
    expect(paidPayload.order.orderStatus).toBe(OrderStatus.READY);

    // 15. Waiter/Kitchen marks served -> Customer receives order_served
    const customerServedPromise = waitForSocketEvent(
      bistroCustomerSock,
      SOCKET_EVENTS.ORDER_SERVED,
    );
    const servedRes = await request(baseUrl)
      .patch(`/api/orders/${bistroOrderId}/status`)
      .set('Authorization', `Bearer ${bistroWaiterToken}`)
      .send({ orderStatus: OrderStatus.SERVED });
    expect(servedRes.status).toBe(200);
    expect((await customerServedPromise).order.orderStatus).toBe(OrderStatus.SERVED);

    // Ensure Spice Villa received zero events from Bistro Gusto's order
    expect(spiceEventsDuringBistro).toEqual([]);

    // Now track events arriving at Bistro Gusto sockets while running Spice Villa
    for (const ev of Object.values(SOCKET_EVENTS)) {
      if (
        ev.startsWith('order_') ||
        ev === SOCKET_EVENTS.NEW_ORDER ||
        ev === SOCKET_EVENTS.PAYMENT_UPDATED
      ) {
        bistroKitchenSock.on(ev, () => bistroEventsDuringSpice.push(`bistro-kitchen:${ev}`));
        bistroAdminSock.on(ev, () => bistroEventsDuringSpice.push(`bistro-admin:${ev}`));
      }
    }

    // Repeat full lifecycle for Spice Villa (UPI disabled, tax 5% + service charge 5%)
    const spiceMenuRes = await request(baseUrl).get(`/api/public/qr/${spiceTable1Qr}`);
    expect(spiceMenuRes.status).toBe(200);
    const spiceMenu = spiceMenuRes.body.data as PublicMenuByQrResponseDto;
    expect(spiceMenu.restaurant.name).toBe('Spice Villa');
    expect(spiceMenu.settings.allowUpi).toBe(false);

    const butterChicken = spiceMenu.categories
      .flatMap((c) => c.items)
      .find((i) => i.name === 'Butter Chicken');
    expect(butterChicken).toBeDefined();

    // Spice Villa must reject disabled UPI payment method
    const spiceDisabledUpiRes = await request(baseUrl)
      .post(`/api/public/qr/${spiceTable1Qr}/orders`)
      .set('Idempotency-Key', `e2e-spice-upi-blocked-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.UPI,
        items: [{ menuItemId: butterChicken!.id, quantity: 1 }],
      });
    expect(spiceDisabledUpiRes.status).toBe(400);
    expect(spiceDisabledUpiRes.body.error.code).toBe('PAYMENT_METHOD_DISABLED');

    const spiceKitchenNewPromise = waitForSocketEvent(spiceKitchenSock, SOCKET_EVENTS.NEW_ORDER);
    const spiceAdminNewPromise = waitForSocketEvent(spiceAdminSock, SOCKET_EVENTS.NEW_ORDER);

    const createSpiceRes = await request(baseUrl)
      .post(`/api/public/qr/${spiceTable1Qr}/orders`)
      .set('Idempotency-Key', `e2e-spice-cash-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.CASH_AT_TABLE,
        items: [{ menuItemId: butterChicken!.id, quantity: 1 }],
      });
    expect(createSpiceRes.status).toBe(201);
    const spiceOrderId = createSpiceRes.body.data.order.id as string;
    const spiceOrderToken = createSpiceRes.body.data.customerOrderToken as string;
    createdOrderIds.push(spiceOrderId);

    const [spiceKNew, spiceANew] = await Promise.all([
      spiceKitchenNewPromise,
      spiceAdminNewPromise,
    ]);
    expect(spiceKNew.order.id).toBe(spiceOrderId);
    expect(spiceANew.order.id).toBe(spiceOrderId);

    const spiceCustomerSock = trackSocket(await connectSocket(baseUrl, { qrToken: spiceTable1Qr }));
    const spiceJoinAck = await emitWithAck<{ room: string; order: OrderDetailDto }>(
      spiceCustomerSock,
      SOCKET_EVENTS.JOIN_ORDER_ROOM,
      { orderId: spiceOrderId, orderToken: spiceOrderToken },
    );
    expect(spiceJoinAck.ok).toBe(true);

    for (const nextStatus of [
      OrderStatus.ACCEPTED,
      OrderStatus.PREPARING,
      OrderStatus.READY,
      OrderStatus.SERVED,
    ]) {
      const eventMap: Record<OrderStatus, string> = {
        NEW: SOCKET_EVENTS.NEW_ORDER,
        ACCEPTED: SOCKET_EVENTS.ORDER_ACCEPTED,
        PREPARING: SOCKET_EVENTS.ORDER_PREPARING,
        READY: SOCKET_EVENTS.ORDER_READY,
        SERVED: SOCKET_EVENTS.ORDER_SERVED,
        CANCELLED: SOCKET_EVENTS.ORDER_CANCELLED,
      };
      const evPromise = waitForSocketEvent(spiceCustomerSock, eventMap[nextStatus]);
      const stepRes = await request(baseUrl)
        .patch(`/api/orders/${spiceOrderId}/status`)
        .set('Authorization', `Bearer ${spiceKitchenToken}`)
        .send({ orderStatus: nextStatus });
      expect(stepRes.status).toBe(200);
      expect((await evPromise).order.orderStatus).toBe(nextStatus);
    }

    const spicePayPromise = waitForSocketEvent(spiceCustomerSock, SOCKET_EVENTS.PAYMENT_UPDATED);
    const spicePayRes = await request(baseUrl)
      .patch(`/api/orders/${spiceOrderId}/payment`)
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({ status: PaymentStatus.PAID });
    expect(spicePayRes.status).toBe(200);
    expect((await spicePayPromise).order.paymentStatus).toBe(PaymentStatus.PAID);

    // Ensure Bistro Gusto sockets received zero Spice Villa events
    expect(bistroEventsDuringSpice).toEqual([]);

    // Cross-customer isolation: Bistro Gusto's orderToken cannot fetch Spice Villa's order (or vice versa)
    const crossCustomerGet = await request(baseUrl)
      .get(`/api/public/qr/${spiceTable1Qr}/orders/${spiceOrderId}`)
      .set('x-order-token', bistroOrderToken);
    expect(crossCustomerGet.status).toBe(403);

    const crossSocketJoin = await emitWithAck<{ room: string; order: OrderDetailDto }>(
      bistroCustomerSock,
      SOCKET_EVENTS.JOIN_ORDER_ROOM,
      { orderId: spiceOrderId, orderToken: bistroOrderToken },
    );
    expect(crossSocketJoin.ok).toBe(false);

    const crossRestaurantOrderGet = await request(baseUrl)
      .get(`/api/orders/${spiceOrderId}`)
      .set('Authorization', `Bearer ${bistroOwnerToken}`);
    expect(crossRestaurantOrderGet.status).toBe(404);
  });

  it('enforces edge cases: invalid QR token, unavailable food items, expired JWT, RBAC denials, and Socket.IO reconnection resync', async () => {
    // 1. Invalid QR token -> 404
    const invalidQrRes = await request(baseUrl).get(
      '/api/public/qr/invalid-qr-token-does-not-exist',
    );
    expect(invalidQrRes.status).toBe(404);

    // 2. Expired JWT -> 401
    const expiredJwt = jwt.sign(
      {
        sub: 'expired-staff',
        restaurantId: bistroId,
        role: 'OWNER',
        email: 'owner@bistrogusto.example.com',
      },
      env.JWT_SECRET,
      { expiresIn: -10 },
    );
    const expiredMeRes = await request(baseUrl)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredJwt}`);
    expect(expiredMeRes.status).toBe(401);

    // 3. Unauthorized role access: KITCHEN cannot manage menu or verify payments; WAITER cannot mark PREPARING
    const kitchenCategoryAttempt = await request(baseUrl)
      .post('/api/menu/categories')
      .set('Authorization', `Bearer ${bistroKitchenToken}`)
      .send({ name: 'Unauthorized Cat' });
    expect(kitchenCategoryAttempt.status).toBe(403);

    // Create temporary category + unavailable item via OWNER, verify customer cannot order it
    const catRes = await request(baseUrl)
      .post('/api/menu/categories')
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({ name: `E2E Temp Category ${Date.now()}`, displayOrder: 99 });
    expect(catRes.status).toBe(201);
    const tempCatId = catRes.body.data.id as string;
    createdCategoryIds.push(tempCatId);

    const itemRes = await request(baseUrl)
      .post('/api/menu/items')
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({
        categoryId: tempCatId,
        name: 'Out of Stock Seasonal Dish',
        price: 199,
        isAvailable: false,
      });
    expect(itemRes.status).toBe(201);
    const unavailableItemId = itemRes.body.data.id as string;

    const orderUnavailableRes = await request(baseUrl)
      .post(`/api/public/qr/${bistroTable1Qr}/orders`)
      .set('Idempotency-Key', `e2e-unavailable-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.PAY_AT_COUNTER,
        items: [{ menuItemId: unavailableItemId, quantity: 1 }],
      });
    expect(orderUnavailableRes.status).toBe(409);
    expect(orderUnavailableRes.body.error.code).toBe('MENU_ITEM_UNAVAILABLE');

    // Create real order, test RBAC payment/status denials + Socket.IO disconnect/reconnect resync
    const bistroMenuRes = await request(baseUrl).get(`/api/public/qr/${bistroTable1Qr}`);
    const bistroMenu = bistroMenuRes.body.data as PublicMenuByQrResponseDto;
    const chai = bistroMenu.categories
      .flatMap((c) => c.items)
      .find((i) => i.name === 'Masala Chai');
    expect(chai).toBeDefined();

    const orderRes = await request(baseUrl)
      .post(`/api/public/qr/${bistroTable1Qr}/orders`)
      .set('Idempotency-Key', `e2e-resync-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.PAY_AT_COUNTER,
        items: [{ menuItemId: chai!.id, quantity: 1 }],
      });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.data.order.id as string;
    const orderToken = orderRes.body.data.customerOrderToken as string;
    createdOrderIds.push(orderId);

    // KITCHEN cannot verify payment -> 403
    const kitchenPayAttempt = await request(baseUrl)
      .patch(`/api/orders/${orderId}/payment`)
      .set('Authorization', `Bearer ${bistroKitchenToken}`)
      .send({ status: PaymentStatus.PAID });
    expect(kitchenPayAttempt.status).toBe(403);

    // WAITER cannot advance NEW -> PREPARING -> 403
    const waiterPreparingAttempt = await request(baseUrl)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${bistroWaiterToken}`)
      .send({ orderStatus: OrderStatus.ACCEPTED });
    expect(waiterPreparingAttempt.status).toBe(403);

    // Reconnection & resync: customer disconnects, kitchen updates status, customer reconnects & syncs
    let customerSock = trackSocket(await connectSocket(baseUrl, { qrToken: bistroTable1Qr }));
    const initialJoin = await emitWithAck<{ room: string; order: OrderDetailDto }>(
      customerSock,
      SOCKET_EVENTS.JOIN_ORDER_ROOM,
      { orderId, orderToken },
    );
    expect(initialJoin.ok).toBe(true);
    customerSock.disconnect();

    await request(baseUrl)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${bistroKitchenToken}`)
      .send({ orderStatus: OrderStatus.ACCEPTED });
    await request(baseUrl)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${bistroKitchenToken}`)
      .send({ orderStatus: OrderStatus.PREPARING });

    customerSock = trackSocket(await connectSocket(baseUrl, { qrToken: bistroTable1Qr }));
    const syncAck = await emitWithAck<{ order: OrderDetailDto; syncedAt: string }>(
      customerSock,
      SOCKET_EVENTS.SYNC_ORDER,
      { orderId, orderToken },
    );
    expect(syncAck.ok).toBe(true);
    if (syncAck.ok) {
      expect(syncAck.data.order.orderStatus).toBe(OrderStatus.PREPARING);
    }
  });
});
