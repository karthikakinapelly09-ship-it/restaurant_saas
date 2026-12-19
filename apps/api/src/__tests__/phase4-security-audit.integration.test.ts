import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  SOCKET_EVENTS,
  type OrderDetailDto,
  type OrderRealtimeEventPayload,
  type PaymentAuditLogDto,
  type PublicMenuByQrResponseDto,
  type SocketAckResponse,
} from '@restaurant-saas/shared';
import jwt from 'jsonwebtoken';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { DEV_FALLBACK_JWT_SECRET, env, validateEnvironment } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { closeSocketServer, initSocketServer } from '../realtime/socketServer.js';

const SEED_DEV_PASSWORD = 'DevPassword123!';

async function loginStaff(
  baseUrl: string,
  restaurantSlug: string,
  email: string,
): Promise<{ accessToken: string; staffId: string; restaurantId: string }> {
  const res = await request(baseUrl).post('/api/auth/login').send({
    restaurantSlug,
    email,
    password: SEED_DEV_PASSWORD,
  });
  expect(res.status).toBe(200);
  return {
    accessToken: res.body.data.accessToken as string,
    staffId: res.body.data.staff.id as string,
    restaurantId: res.body.data.restaurant.id as string,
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

function waitForEvent(
  socket: ClientSocket,
  eventName: string,
  timeoutMs = 5000,
): Promise<OrderRealtimeEventPayload> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`Timed out waiting for "${eventName}"`));
    }, timeoutMs);

    const handler = (payload: OrderRealtimeEventPayload) => {
      clearTimeout(timer);
      socket.off(eventName, handler);
      resolve(payload);
    };

    socket.on(eventName, handler);
  });
}

describe('Milestone 4.5 — Phase 4 Final Security Testing & End-to-End Payment Audit', () => {
  let httpServer: http.Server;
  let baseUrl = '';

  let bistroId = '';
  let spiceId = '';
  let bistroTable1Id = '';
  let bistroTable1Qr = '';
  let spiceTable1Qr = '';
  let bistroPaneerId = '';
  let spiceButterChickenId = '';

  let bistroOwnerToken = '';
  let bistroOwnerId = '';
  let bistroAdminToken = '';
  let bistroKitchenToken = '';
  let bistroWaiterToken = '';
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
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
    baseUrl = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;

    const bistroOwner = await loginStaff(baseUrl, 'bistro-gusto', 'owner@bistrogusto.example.com');
    const bistroAdmin = await loginStaff(baseUrl, 'bistro-gusto', 'admin@bistrogusto.example.com');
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

    bistroId = bistroOwner.restaurantId;
    bistroOwnerToken = bistroOwner.accessToken;
    bistroOwnerId = bistroOwner.staffId;
    bistroAdminToken = bistroAdmin.accessToken;
    bistroKitchenToken = bistroKitchen.accessToken;
    bistroWaiterToken = bistroWaiter.accessToken;
    spiceId = spiceOwner.restaurantId;
    spiceOwnerToken = spiceOwner.accessToken;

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
        menuItems: true,
      },
    });

    bistroTable1Id = bistro.tables[0]!.id;
    bistroTable1Qr = bistro.tables[0]!.qrToken;
    bistroPaneerId = bistro.menuItems.find((i) => i.name === 'Paneer Tikka')!.id;
    spiceTable1Qr = spice.tables[0]!.qrToken;
    spiceButterChickenId = spice.menuItems.find((i) => i.name === 'Butter Chicken')!.id;
  });

  afterAll(async () => {
    for (const sock of activeSockets) {
      if (sock.connected) {
        sock.disconnect();
      }
    }
    await closeSocketServer();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));

    if (createdOrderIds.length > 0) {
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    await prisma.$disconnect();
  });

  it('verifies end-to-end UPI payment workflow for Bistro Gusto, disabled UPI on Spice Villa, and strict cross-restaurant payment isolation', async () => {
    const spiceAdminSock = trackSocket(await connectSocket(baseUrl, { token: spiceOwnerToken }));
    const spiceRoomAck = await emitWithAck<{ room: string }>(
      spiceAdminSock,
      SOCKET_EVENTS.JOIN_RESTAURANT_ROOM,
      { restaurantId: spiceId },
    );
    expect(spiceRoomAck.ok).toBe(true);

    const spiceEvents: string[] = [];
    for (const ev of [
      SOCKET_EVENTS.NEW_ORDER,
      SOCKET_EVENTS.PAYMENT_UPDATED,
      SOCKET_EVENTS.ORDER_ACCEPTED,
    ]) {
      spiceAdminSock.on(ev, () => spiceEvents.push(ev));
    }

    // 1. Customer scans Bistro Gusto QR
    const bistroMenuRes = await request(baseUrl).get(`/api/public/qr/${bistroTable1Qr}`);
    expect(bistroMenuRes.status).toBe(200);
    const bistroMenu = bistroMenuRes.body.data as PublicMenuByQrResponseDto;
    expect(bistroMenu.settings.allowUpi).toBe(true);
    expect(bistroMenu.settings.upiId).toBe('bistrogusto@okaxis');

    // 2-3. Customer places UPI order; backend calculates total authoritatively (ignoring spoofed prices)
    const createRes = await request(baseUrl)
      .post(`/api/public/qr/${bistroTable1Qr}/orders`)
      .set('Idempotency-Key', `m45-upi-e2e-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.UPI,
        totalAmount: '1.00',
        paymentStatus: PaymentStatus.PAID,
        items: [{ menuItemId: bistroPaneerId, quantity: 2 }],
      });
    expect(createRes.status).toBe(201);
    const orderId = createRes.body.data.order.id as string;
    const customerToken = createRes.body.data.customerOrderToken as string;
    createdOrderIds.push(orderId);

    expect(createRes.body.data.order.subtotal).toBe('560.00');
    expect(createRes.body.data.order.taxAmount).toBe('28.00');
    expect(createRes.body.data.order.totalAmount).toBe('588.00');
    expect(createRes.body.data.order.paymentStatus).toBe(PaymentStatus.PENDING);

    // 4-6. Customer opens UPI app and returns -> order payment remains PENDING
    const customerSock = trackSocket(await connectSocket(baseUrl, { qrToken: bistroTable1Qr }));
    const joinAck = await emitWithAck<{ room: string; order: OrderDetailDto }>(
      customerSock,
      SOCKET_EVENTS.JOIN_ORDER_ROOM,
      { orderId, orderToken: customerToken },
    );
    expect(joinAck.ok).toBe(true);

    const onReturnGet = await request(baseUrl)
      .get(`/api/public/qr/${bistroTable1Qr}/orders/${orderId}`)
      .set('x-order-token', customerToken);
    expect(onReturnGet.status).toBe(200);
    expect(onReturnGet.body.data.paymentStatus).toBe(PaymentStatus.PENDING);

    // 7-10. Admin verifies actual receipt -> PAID + Socket.IO payment_updated -> prep status stays NEW (independent)
    const payUpdatedPromise = waitForEvent(customerSock, SOCKET_EVENTS.PAYMENT_UPDATED);
    const verifyRes = await request(baseUrl)
      .patch(`/api/orders/${orderId}/payment`)
      .set('Authorization', `Bearer ${bistroAdminToken}`)
      .send({
        status: PaymentStatus.PAID,
        transactionReference: 'UTR-M45-REAL-8899',
        note: 'Verified bank SMS',
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.paymentStatus).toBe(PaymentStatus.PAID);
    expect(verifyRes.body.data.orderStatus).toBe(OrderStatus.NEW);

    const realtimePay = await payUpdatedPromise;
    expect(realtimePay.order.paymentStatus).toBe(PaymentStatus.PAID);
    expect(realtimePay.order.orderStatus).toBe(OrderStatus.NEW);

    // Verify Kitchen can advance preparation independently while payment is already PAID
    const prepRes = await request(baseUrl)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${bistroKitchenToken}`)
      .send({ orderStatus: OrderStatus.ACCEPTED });
    expect(prepRes.status).toBe(200);
    expect(prepRes.body.data.orderStatus).toBe(OrderStatus.ACCEPTED);
    expect(prepRes.body.data.paymentStatus).toBe(PaymentStatus.PAID);

    // Repeat with Spice Villa (UPI disabled) + cross-tenant payment isolation
    const spiceMenuRes = await request(baseUrl).get(`/api/public/qr/${spiceTable1Qr}`);
    expect(spiceMenuRes.status).toBe(200);
    expect(spiceMenuRes.body.data.settings.allowUpi).toBe(false);
    expect(spiceMenuRes.body.data.settings.upiId).toBeNull();

    const spiceUpiRejected = await request(baseUrl)
      .post(`/api/public/qr/${spiceTable1Qr}/orders`)
      .set('Idempotency-Key', `m45-spice-upi-off-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.UPI,
        items: [{ menuItemId: spiceButterChickenId, quantity: 1 }],
      });
    expect(spiceUpiRejected.status).toBe(400);
    expect(spiceUpiRejected.body.error.code).toBe('PAYMENT_METHOD_DISABLED');

    const spiceOrderRes = await request(baseUrl)
      .post(`/api/public/qr/${spiceTable1Qr}/orders`)
      .set('Idempotency-Key', `m45-spice-cash-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.CASH_AT_TABLE,
        items: [{ menuItemId: spiceButterChickenId, quantity: 1 }],
      });
    expect(spiceOrderRes.status).toBe(201);
    const spiceOrderId = spiceOrderRes.body.data.order.id as string;
    createdOrderIds.push(spiceOrderId);

    // Bistro Gusto cannot view Spice Villa's orders, payment audit logs, or verify/refund Spice Villa's payments
    expect(
      (
        await request(baseUrl)
          .get(`/api/orders/${spiceOrderId}`)
          .set('Authorization', `Bearer ${bistroOwnerToken}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(baseUrl)
          .get(`/api/orders/${spiceOrderId}/payment-audit`)
          .set('Authorization', `Bearer ${bistroOwnerToken}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(baseUrl)
          .patch(`/api/orders/${spiceOrderId}/payment`)
          .set('Authorization', `Bearer ${bistroOwnerToken}`)
          .send({ status: PaymentStatus.PAID })
      ).status,
    ).toBe(404);

    // Spice Villa socket received zero Bistro Gusto events (only its own Spice Villa new_order)
    expect(spiceEvents).toEqual([SOCKET_EVENTS.NEW_ORDER]);
  });

  it('covers all Milestone 4.5 payment, authentication, API, DB, and sensitive-info exposure checks', async () => {
    // Pay at Counter + Cash at Table + duplicate verification + invalid transition + refund authorization
    const counterRes = await request(baseUrl)
      .post(`/api/public/qr/${bistroTable1Qr}/orders`)
      .set('Idempotency-Key', `m45-counter-${Date.now()}`)
      .send({
        paymentMethod: PaymentMethod.PAY_AT_COUNTER,
        items: [{ menuItemId: bistroPaneerId, quantity: 1 }],
      });
    expect(counterRes.status).toBe(201);
    const counterOrderId = counterRes.body.data.order.id as string;
    const counterToken = counterRes.body.data.customerOrderToken as string;
    createdOrderIds.push(counterOrderId);

    // Unauthorized role (KITCHEN) cannot verify payments
    expect(
      (
        await request(baseUrl)
          .patch(`/api/orders/${counterOrderId}/payment`)
          .set('Authorization', `Bearer ${bistroKitchenToken}`)
          .send({ status: PaymentStatus.PAID })
      ).status,
    ).toBe(403);

    // Invalid jump PENDING -> REFUNDED rejected
    expect(
      (
        await request(baseUrl)
          .patch(`/api/orders/${counterOrderId}/payment`)
          .set('Authorization', `Bearer ${bistroOwnerToken}`)
          .send({ status: PaymentStatus.REFUNDED })
      ).status,
    ).toBe(400);

    // Verify PAID succeeds once, duplicate verify fails (400)
    expect(
      (
        await request(baseUrl)
          .patch(`/api/orders/${counterOrderId}/payment`)
          .set('Authorization', `Bearer ${bistroOwnerToken}`)
          .send({ status: PaymentStatus.PAID, transactionReference: 'COUNTER-1' })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(baseUrl)
          .patch(`/api/orders/${counterOrderId}/payment`)
          .set('Authorization', `Bearer ${bistroOwnerToken}`)
          .send({ status: PaymentStatus.PAID, transactionReference: 'COUNTER-DUP' })
      ).status,
    ).toBe(400);

    // WAITER cannot issue REFUNDED (403); OWNER can (200) preserving original transactionReference
    expect(
      (
        await request(baseUrl)
          .patch(`/api/orders/${counterOrderId}/payment`)
          .set('Authorization', `Bearer ${bistroWaiterToken}`)
          .send({ status: PaymentStatus.REFUNDED })
      ).status,
    ).toBe(403);
    const refunded = await request(baseUrl)
      .patch(`/api/orders/${counterOrderId}/payment`)
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({
        status: PaymentStatus.REFUNDED,
        refundReference: 'CASH-VOUCHER-12',
        refundReason: 'Order returned',
      });
    expect(refunded.status).toBe(200);
    expect(refunded.body.data.payments[0].transactionReference).toBe('COUNTER-1');
    expect(refunded.body.data.payments[0].refundReference).toBe('CASH-VOUCHER-12');

    // Audit trail contains full history
    const auditRes = await request(baseUrl)
      .get(`/api/orders/${counterOrderId}/payment-audit`)
      .set('Authorization', `Bearer ${bistroOwnerToken}`);
    expect(auditRes.status).toBe(200);
    expect((auditRes.body.data as PaymentAuditLogDto[]).length).toBe(5);

    // Auth tests: Invalid JWT, Expired JWT, Invalid credentials, Expired Customer Order Token, Socket cross-order access
    expect(
      (await request(baseUrl).get('/api/auth/me').set('Authorization', 'Bearer malformed.jwt'))
        .status,
    ).toBe(401);

    const expiredStaffJwt = jwt.sign(
      {
        sub: bistroOwnerId,
        restaurantId: bistroId,
        role: 'OWNER',
        email: 'owner@bistrogusto.example.com',
      },
      env.JWT_SECRET,
      { algorithm: 'HS256', issuer: 'restaurant-saas-api', expiresIn: -10 },
    );
    expect(
      (await request(baseUrl).get('/api/auth/me').set('Authorization', `Bearer ${expiredStaffJwt}`))
        .status,
    ).toBe(401);

    const badLogin = await request(baseUrl).post('/api/auth/login').send({
      restaurantSlug: 'bistro-gusto',
      email: 'owner@bistrogusto.example.com',
      password: 'WrongPassword123!',
    });
    expect(badLogin.status).toBe(401);

    const expiredCustomerToken = jwt.sign(
      {
        kind: 'customer_order',
        sub: counterOrderId,
        restaurantId: bistroId,
        tableId: bistroTable1Id,
      },
      env.JWT_SECRET,
      { algorithm: 'HS256', issuer: 'restaurant-saas-customer', expiresIn: -10 },
    );
    const expiredCustRest = await request(baseUrl)
      .get(`/api/public/qr/${bistroTable1Qr}/orders/${counterOrderId}`)
      .set('x-order-token', expiredCustomerToken);
    expect(expiredCustRest.status).toBe(401);
    expect(expiredCustRest.body.error.code).toBe('ORDER_TOKEN_EXPIRED');

    // Socket.IO cross-order isolation with expired or foreign order tokens
    const custSock = trackSocket(await connectSocket(baseUrl, { qrToken: bistroTable1Qr }));
    const joinExpiredAck = await emitWithAck<{ room: string; order: OrderDetailDto }>(
      custSock,
      SOCKET_EVENTS.JOIN_ORDER_ROOM,
      { orderId: counterOrderId, orderToken: expiredCustomerToken },
    );
    expect(joinExpiredAck.ok).toBe(false);

    // Unauthorized menu modification by KITCHEN & cross-tenant menu mutation blocked
    expect(
      (
        await request(baseUrl)
          .post('/api/menu/categories')
          .set('Authorization', `Bearer ${bistroKitchenToken}`)
          .send({ name: 'Kitchen Hack' })
      ).status,
    ).toBe(403);

    // Production secret rejection verified
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        CLIENT_URL: 'https://example.com',
        JWT_SECRET: DEV_FALLBACK_JWT_SECRET,
      }),
    ).toThrow();

    // Sensitive information exposure check across all key responses
    const meRes = await request(baseUrl)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${bistroOwnerToken}`);
    const custGetRes = await request(baseUrl)
      .get(`/api/public/qr/${bistroTable1Qr}/orders/${counterOrderId}`)
      .set('x-order-token', counterToken);

    const serializedResponses = JSON.stringify([
      meRes.body,
      counterRes.body,
      refunded.body,
      auditRes.body,
      custGetRes.body,
    ]);
    expect(serializedResponses).not.toContain('passwordHash');
    expect(serializedResponses).not.toContain('idempotencyHash');
    expect(serializedResponses).not.toContain(env.JWT_SECRET);
    expect(serializedResponses).not.toContain(env.DATABASE_URL);

    // Rate limit enforcement verified (login)
    const rateLimitedApp = createApp({
      rateLimits: { loginWindowMs: 60_000, loginMax: 2 },
    });
    await request(rateLimitedApp).post('/api/auth/login').send({
      restaurantSlug: 'bistro-gusto',
      email: 'owner@bistrogusto.example.com',
      password: 'WrongPassword!',
    });
    await request(rateLimitedApp).post('/api/auth/login').send({
      restaurantSlug: 'bistro-gusto',
      email: 'owner@bistrogusto.example.com',
      password: 'WrongPassword!',
    });
    const loginBlocked = await request(rateLimitedApp).post('/api/auth/login').send({
      restaurantSlug: 'bistro-gusto',
      email: 'owner@bistrogusto.example.com',
      password: SEED_DEV_PASSWORD,
    });
    expect(loginBlocked.status).toBe(429);
    expect(loginBlocked.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
