import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  SOCKET_EVENTS,
  type OrderDetailDto,
  type SocketAckResponse,
} from '@restaurant-saas/shared';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { prisma } from '../../../config/prisma.js';
import { closeSocketServer, initSocketServer } from '../../../realtime/socketServer.js';

const SEED_DEV_PASSWORD = 'DevPassword123!';

async function loginAs(
  app: ReturnType<typeof createApp>,
  restaurantSlug: string,
  email: string,
): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({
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

describe('Phase 2.5 Hardening — Rate Limits, Customer Tokens, Advisory Locks, Idempotency Hash & Payment Rules', () => {
  const app = createApp();

  let bistroOwnerToken = '';
  let bistroTable1Qr = '';
  let bistroChaiId = '';
  let bistroPaneerId = '';

  const createdOrderIds: string[] = [];

  beforeAll(async () => {
    bistroOwnerToken = await loginAs(app, 'bistro-gusto', 'owner@bistrogusto.example.com');

    const bistro = await prisma.restaurant.findUniqueOrThrow({
      where: { slug: 'bistro-gusto' },
      include: {
        tables: { orderBy: { tableNumber: 'asc' } },
        menuItems: true,
      },
    });

    bistroTable1Qr = bistro.tables[0]!.qrToken;
    bistroChaiId = bistro.menuItems.find((i) => i.name === 'Masala Chai')!.id;
    bistroPaneerId = bistro.menuItems.find((i) => i.name === 'Paneer Tikka')!.id;
  });

  afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    await prisma.$disconnect();
  });

  describe('1. Rate Limiting on Staff Login & Public QR Ordering', () => {
    it('enforces 429 RATE_LIMIT_EXCEEDED on staff login and public QR order creation', async () => {
      const rateLimitedApp = createApp({
        rateLimits: {
          loginWindowMs: 60_000,
          loginMax: 3,
          publicOrderWindowMs: 60_000,
          publicOrderMax: 2,
        },
      });

      for (let i = 0; i < 3; i += 1) {
        const res = await request(rateLimitedApp).post('/api/auth/login').send({
          restaurantSlug: 'bistro-gusto',
          email: 'owner@bistrogusto.example.com',
          password: 'WrongPassword!',
        });
        expect(res.status).toBe(401);
      }

      const blockedLogin = await request(rateLimitedApp).post('/api/auth/login').send({
        restaurantSlug: 'bistro-gusto',
        email: 'owner@bistrogusto.example.com',
        password: SEED_DEV_PASSWORD,
      });
      expect(blockedLogin.status).toBe(429);
      expect(blockedLogin.body.error.code).toBe('RATE_LIMIT_EXCEEDED');

      for (let i = 0; i < 2; i += 1) {
        const orderRes = await request(rateLimitedApp)
          .post(`/api/public/qr/${bistroTable1Qr}/orders`)
          .set('Idempotency-Key', `rl-order-${Date.now()}-${i}`)
          .send({
            paymentMethod: PaymentMethod.PAY_AT_COUNTER,
            items: [{ menuItemId: bistroChaiId, quantity: 1 }],
          });
        expect(orderRes.status).toBe(201);
        createdOrderIds.push(orderRes.body.data.order.id as string);
      }

      const blockedOrder = await request(rateLimitedApp)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `rl-order-blocked-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroChaiId, quantity: 1 }],
        });
      expect(blockedOrder.status).toBe(429);
      expect(blockedOrder.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    });
  });

  describe('2. Ephemeral Customer Order Access Tokens (REST & Socket.IO)', () => {
    it('blocks customer REST and Socket.IO order access without a valid order-scoped customerOrderToken', async () => {
      const orderARes = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `ephem-a-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroChaiId, quantity: 1 }],
        });
      expect(orderARes.status).toBe(201);
      const orderAId = orderARes.body.data.order.id as string;
      const orderAToken = orderARes.body.data.customerOrderToken as string;
      createdOrderIds.push(orderAId);

      const orderBRes = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `ephem-b-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroChaiId, quantity: 1 }],
        });
      expect(orderBRes.status).toBe(201);
      const orderBId = orderBRes.body.data.order.id as string;
      const orderBToken = orderBRes.body.data.customerOrderToken as string;
      createdOrderIds.push(orderBId);

      // Missing customerOrderToken -> 401
      const missingRes = await request(app).get(
        `/api/public/qr/${bistroTable1Qr}/orders/${orderAId}`,
      );
      expect(missingRes.status).toBe(401);
      expect(missingRes.body.error.code).toBe('CUSTOMER_ORDER_TOKEN_REQUIRED');

      // Staff JWT cannot be used as customerOrderToken -> 401
      const staffTokenAttempt = await request(app)
        .get(`/api/public/qr/${bistroTable1Qr}/orders/${orderAId}`)
        .set('x-order-token', bistroOwnerToken);
      expect(staffTokenAttempt.status).toBe(401);
      expect(staffTokenAttempt.body.error.code).toBe('INVALID_ORDER_TOKEN');

      // Token from Order B on the SAME table cannot access Order A -> 403
      const sameTableOtherOrder = await request(app)
        .get(`/api/public/qr/${bistroTable1Qr}/orders/${orderAId}`)
        .set('x-order-token', orderBToken);
      expect(sameTableOtherOrder.status).toBe(403);
      expect(sameTableOtherOrder.body.error.code).toBe('FORBIDDEN');

      // Matching ephemeral token succeeds strictly via header; ?orderToken query param is rejected
      const validHeader = await request(app)
        .get(`/api/public/qr/${bistroTable1Qr}/orders/${orderAId}`)
        .set('x-order-token', orderAToken);
      expect(validHeader.status).toBe(200);
      expect(validHeader.body.data.id).toBe(orderAId);

      const rejectedQuery = await request(app).get(
        `/api/public/qr/${bistroTable1Qr}/orders/${orderBId}?orderToken=${encodeURIComponent(orderBToken)}`,
      );
      expect(rejectedQuery.status).toBe(401);
      expect(rejectedQuery.body.error.code).toBe('CUSTOMER_ORDER_TOKEN_REQUIRED');

      // Socket.IO enforcement
      const httpServer = http.createServer(app);
      initSocketServer(httpServer);
      await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
      const port = (httpServer.address() as AddressInfo).port;
      const baseUrl = `http://127.0.0.1:${port}`;

      try {
        // Reconnect with orderId but missing/wrong orderToken rejected in handshake
        await expect(
          connectSocket(baseUrl, { qrToken: bistroTable1Qr, orderId: orderAId }),
        ).rejects.toThrow('UNAUTHORIZED');
        await expect(
          connectSocket(baseUrl, {
            qrToken: bistroTable1Qr,
            orderId: orderAId,
            orderToken: orderBToken,
          }),
        ).rejects.toThrow('UNAUTHORIZED');

        const customerSock = await connectSocket(baseUrl, { qrToken: bistroTable1Qr });

        // join_order_room without orderToken rejected
        const joinNoToken = await emitWithAck<{ room: string; order: OrderDetailDto }>(
          customerSock,
          SOCKET_EVENTS.JOIN_ORDER_ROOM,
          { orderId: orderAId },
        );
        expect(joinNoToken.ok).toBe(false);
        if (!joinNoToken.ok) {
          expect(joinNoToken.error.code).toBe('CUSTOMER_ORDER_TOKEN_REQUIRED');
        }

        // join_order_room with Order B token for Order A rejected
        const joinWrongToken = await emitWithAck<{ room: string; order: OrderDetailDto }>(
          customerSock,
          SOCKET_EVENTS.JOIN_ORDER_ROOM,
          { orderId: orderAId, orderToken: orderBToken },
        );
        expect(joinWrongToken.ok).toBe(false);
        if (!joinWrongToken.ok) {
          expect(joinWrongToken.error.code).toBe('FORBIDDEN');
        }

        // sync_order without orderToken rejected
        const syncNoToken = await emitWithAck<{ order: OrderDetailDto; syncedAt: string }>(
          customerSock,
          SOCKET_EVENTS.SYNC_ORDER,
          { orderId: orderAId },
        );
        expect(syncNoToken.ok).toBe(false);
        if (!syncNoToken.ok) {
          expect(syncNoToken.error.code).toBe('CUSTOMER_ORDER_TOKEN_REQUIRED');
        }

        customerSock.disconnect();
      } finally {
        await closeSocketServer();
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
    });
  });

  describe('3. Concurrent Order Number Allocation (Advisory Locking)', () => {
    it('allocates sequential unique orderNumbers cleanly across 10 simultaneous order submissions', async () => {
      const batchPrefix = `conc-${Date.now()}`;
      const requests = Array.from({ length: 10 }, (_, idx) =>
        request(app)
          .post(`/api/public/qr/${bistroTable1Qr}/orders`)
          .set('Idempotency-Key', `${batchPrefix}-${idx}`)
          .send({
            paymentMethod: PaymentMethod.PAY_AT_COUNTER,
            items: [{ menuItemId: bistroChaiId, quantity: 1 }],
          }),
      );

      const responses = await Promise.all(requests);
      for (const res of responses) {
        expect(res.status).toBe(201);
        createdOrderIds.push(res.body.data.order.id as string);
      }

      const orderNumbers = responses.map((res) => res.body.data.order.orderNumber as number);
      const uniqueOrderNumbers = new Set(orderNumbers);
      expect(uniqueOrderNumbers.size).toBe(10);

      const sorted = [...orderNumbers].sort((a, b) => a - b);
      for (let i = 1; i < sorted.length; i += 1) {
        expect(sorted[i]).toBe(sorted[i - 1]! + 1);
      }
    });
  });

  describe('4. Idempotency Request Hash Validation', () => {
    it('rejects reusing an idempotencyKey with different items, quantities, or paymentMethod (409)', async () => {
      const key = `hash-idem-${Date.now()}`;

      const first = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', key)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroPaneerId, quantity: 1 }],
        });
      expect(first.status).toBe(201);
      createdOrderIds.push(first.body.data.order.id as string);

      // Identical retry -> 200 deduplicated
      const sameRetry = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', key)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroPaneerId, quantity: 1 }],
        });
      expect(sameRetry.status).toBe(200);
      expect(sameRetry.body.data.deduplicated).toBe(true);

      // Changed quantity -> 409 IDEMPOTENCY_CONFLICT
      const diffQty = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', key)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroPaneerId, quantity: 2 }],
        });
      expect(diffQty.status).toBe(409);
      expect(diffQty.body.error.code).toBe('IDEMPOTENCY_CONFLICT');

      // Changed paymentMethod -> 409 IDEMPOTENCY_CONFLICT
      const diffMethod = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', key)
        .send({
          paymentMethod: PaymentMethod.UPI,
          items: [{ menuItemId: bistroPaneerId, quantity: 1 }],
        });
      expect(diffMethod.status).toBe(409);
      expect(diffMethod.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
    });
  });

  describe('5. Strict Payment Status Transitions (Including Cancelled Orders)', () => {
    it('enforces valid payment status transitions and blocks invalid transitions', async () => {
      const createRes = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `pay-rules-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.UPI,
          items: [{ menuItemId: bistroChaiId, quantity: 1 }],
        });
      expect(createRes.status).toBe(201);
      const orderId = createRes.body.data.order.id as string;
      createdOrderIds.push(orderId);

      // Cannot jump PENDING -> REFUNDED
      const pendingToRefunded = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ status: PaymentStatus.REFUNDED });
      expect(pendingToRefunded.status).toBe(400);
      expect(pendingToRefunded.body.error.code).toBe('INVALID_PAYMENT_TRANSITION');

      // PENDING -> FAILED -> PENDING -> PAID allowed
      const toFailed = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ status: PaymentStatus.FAILED });
      expect(toFailed.status).toBe(200);

      const backToPending = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ status: PaymentStatus.PENDING });
      expect(backToPending.status).toBe(200);

      const toPaid = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ status: PaymentStatus.PAID, transactionReference: 'UPI-REF-777' });
      expect(toPaid.status).toBe(200);

      // Cannot revert PAID -> PENDING or PAID -> FAILED or PAID -> PAID
      for (const badTarget of [PaymentStatus.PENDING, PaymentStatus.FAILED, PaymentStatus.PAID]) {
        const res = await request(app)
          .patch(`/api/orders/${orderId}/payment`)
          .set('Authorization', `Bearer ${bistroOwnerToken}`)
          .send({ status: badTarget });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('INVALID_PAYMENT_TRANSITION');
      }

      // PAID -> REFUNDED allowed, then terminal (REFUNDED -> PAID blocked)
      const toRefunded = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ status: PaymentStatus.REFUNDED });
      expect(toRefunded.status).toBe(200);

      const fromRefunded = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ status: PaymentStatus.PAID });
      expect(fromRefunded.status).toBe(400);
      expect(fromRefunded.body.error.code).toBe('INVALID_PAYMENT_TRANSITION');
    });

    it('blocks marking a cancelled unpaid order as PAID while allowing refunds on cancelled paid orders', async () => {
      // Unpaid cancelled order cannot become PAID
      const unpaidRes = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `cancel-unpaid-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroChaiId, quantity: 1 }],
        });
      const unpaidOrderId = unpaidRes.body.data.order.id as string;
      createdOrderIds.push(unpaidOrderId);

      await request(app)
        .post(`/api/orders/${unpaidOrderId}/cancel`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);

      const payCancelled = await request(app)
        .patch(`/api/orders/${unpaidOrderId}/payment`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ status: PaymentStatus.PAID });
      expect(payCancelled.status).toBe(400);
      expect(payCancelled.body.error.code).toBe('INVALID_PAYMENT_TRANSITION');

      // Paid order cancelled later CAN be refunded
      const paidRes = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `cancel-paid-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.UPI,
          items: [{ menuItemId: bistroChaiId, quantity: 1 }],
        });
      const paidOrderId = paidRes.body.data.order.id as string;
      createdOrderIds.push(paidOrderId);

      await request(app)
        .patch(`/api/orders/${paidOrderId}/payment`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ status: PaymentStatus.PAID, transactionReference: 'UPI-PAID-888' });

      const cancelPaid = await request(app)
        .post(`/api/orders/${paidOrderId}/cancel`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(cancelPaid.status).toBe(200);
      expect(cancelPaid.body.data.orderStatus).toBe(OrderStatus.CANCELLED);

      const refundCancelledPaid = await request(app)
        .patch(`/api/orders/${paidOrderId}/payment`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ status: PaymentStatus.REFUNDED, transactionReference: 'UPI-REFUND-888' });
      expect(refundCancelledPaid.status).toBe(200);
      expect(refundCancelledPaid.body.data.paymentStatus).toBe(PaymentStatus.REFUNDED);
    });
  });
});
