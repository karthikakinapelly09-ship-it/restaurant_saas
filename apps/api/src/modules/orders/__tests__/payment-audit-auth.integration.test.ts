import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { PaymentMethod, PaymentStatus, type PaymentAuditLogDto } from '@restaurant-saas/shared';
import jwt from 'jsonwebtoken';
import { io as ioClient } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { env } from '../../../config/env.js';
import { prisma } from '../../../config/prisma.js';
import { closeSocketServer, initSocketServer } from '../../../realtime/socketServer.js';

const SEED_DEV_PASSWORD = 'DevPassword123!';

async function loginAs(
  app: ReturnType<typeof createApp>,
  restaurantSlug: string,
  email: string,
): Promise<{ accessToken: string; staffId: string; restaurantId: string }> {
  const res = await request(app).post('/api/auth/login').send({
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

describe('Milestone 4.2 & 4.3 — Payment Audit, Refund RBAC & Auth Security', () => {
  const app = createApp();

  let bistroOwnerToken = '';
  let bistroOwnerId = '';
  let bistroAdminToken = '';
  let bistroAdminId = '';
  let bistroWaiterToken = '';
  let bistroKitchenToken = '';
  let spiceOwnerToken = '';

  let bistroTable1Qr = '';
  let bistroChaiId = '';

  const createdOrderIds: string[] = [];

  beforeAll(async () => {
    const owner = await loginAs(app, 'bistro-gusto', 'owner@bistrogusto.example.com');
    const admin = await loginAs(app, 'bistro-gusto', 'admin@bistrogusto.example.com');
    const waiter = await loginAs(app, 'bistro-gusto', 'waiter@bistrogusto.example.com');
    const kitchen = await loginAs(app, 'bistro-gusto', 'kitchen@bistrogusto.example.com');
    const spiceOwner = await loginAs(app, 'spice-villa', 'owner@spicevilla.example.com');

    bistroOwnerToken = owner.accessToken;
    bistroOwnerId = owner.staffId;
    bistroAdminToken = admin.accessToken;
    bistroAdminId = admin.staffId;
    bistroWaiterToken = waiter.accessToken;
    bistroKitchenToken = kitchen.accessToken;
    spiceOwnerToken = spiceOwner.accessToken;

    const bistro = await prisma.restaurant.findUniqueOrThrow({
      where: { slug: 'bistro-gusto' },
      include: {
        tables: { orderBy: { tableNumber: 'asc' } },
        menuItems: true,
      },
    });
    bistroTable1Qr = bistro.tables[0]!.qrToken;
    bistroChaiId = bistro.menuItems.find((i) => i.name === 'Masala Chai')!.id;
  });

  afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    await prisma.$disconnect();
  });

  describe('Milestone 4.2 — Atomic Payment Audit Trail, Preserved Verification & Refund RBAC', () => {
    it('preserves original verification fields on manual refund, records atomic audit logs, and logs rejected operations cleanly', async () => {
      const createRes = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `m42-audit-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.UPI,
          items: [{ menuItemId: bistroChaiId, quantity: 2 }],
        });
      expect(createRes.status).toBe(201);
      const orderId = createRes.body.data.order.id as string;
      createdOrderIds.push(orderId);

      // 1. Rejected transition PENDING -> REFUNDED persists a failed audit entry
      const rejectedPendingRefund = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ status: PaymentStatus.REFUNDED, refundReason: 'Invalid early refund' });
      expect(rejectedPendingRefund.status).toBe(400);
      expect(rejectedPendingRefund.body.error.code).toBe('INVALID_PAYMENT_TRANSITION');

      // 2. Owner verifies payment -> PAID (with transactionReference & note)
      const verifyRes = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({
          status: PaymentStatus.PAID,
          transactionReference: 'UTR-ORIG-55511',
          note: 'Confirmed on Axis UPI merchant app',
        });
      expect(verifyRes.status).toBe(200);
      const verifiedPayment = verifyRes.body.data.payments[0];
      expect(verifiedPayment.verifiedByStaffId).toBe(bistroOwnerId);
      expect(verifiedPayment.verifiedAt).toBeTruthy();
      expect(verifiedPayment.transactionReference).toBe('UTR-ORIG-55511');
      const originalVerifiedAt = verifiedPayment.verifiedAt as string;

      // 3. WAITER is forbidden (403) from marking PAID order as REFUNDED, and rejected attempt is audited
      const waiterRefundAttempt = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${bistroWaiterToken}`)
        .send({
          status: PaymentStatus.REFUNDED,
          refundReference: 'WAITER-UNAUTH-REF',
        });
      expect(waiterRefundAttempt.status).toBe(403);
      expect(waiterRefundAttempt.body.error.code).toBe('FORBIDDEN');

      // 4. Cross-tenant OWNER cannot write audit records onto Bistro Gusto's order
      const crossTenantAttempt = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${spiceOwnerToken}`)
        .send({ status: PaymentStatus.REFUNDED });
      expect(crossTenantAttempt.status).toBe(404);

      const crossAuditRead = await request(app)
        .get(`/api/orders/${orderId}/payment-audit`)
        .set('Authorization', `Bearer ${spiceOwnerToken}`);
      expect(crossAuditRead.status).toBe(404);

      // 5. ADMIN records manual refund -> preserves original verification proof & populates dedicated refund fields
      const adminRefundRes = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${bistroAdminToken}`)
        .send({
          status: PaymentStatus.REFUNDED,
          refundReference: 'REFUND-UTR-9901',
          refundReason: 'Manual UPI refund issued after kitchen shortage',
        });
      expect(adminRefundRes.status).toBe(200);
      const refundedPayment = adminRefundRes.body.data.payments[0];
      expect(refundedPayment.status).toBe(PaymentStatus.REFUNDED);
      expect(refundedPayment.verifiedByStaffId).toBe(bistroOwnerId);
      expect(refundedPayment.verifiedAt).toBe(originalVerifiedAt);
      expect(refundedPayment.transactionReference).toBe('UTR-ORIG-55511');
      expect(refundedPayment.refundReference).toBe('REFUND-UTR-9901');
      expect(refundedPayment.refundReason).toBe('Manual UPI refund issued after kitchen shortage');
      expect(refundedPayment.refundedByStaffId).toBe(bistroAdminId);
      expect(refundedPayment.refundedAt).toBeTruthy();

      // 6. Inspect audit log via API (KITCHEN blocked with 403)
      const kitchenAuditAttempt = await request(app)
        .get(`/api/orders/${orderId}/payment-audit`)
        .set('Authorization', `Bearer ${bistroKitchenToken}`);
      expect(kitchenAuditAttempt.status).toBe(403);

      const auditRes = await request(app)
        .get(`/api/orders/${orderId}/payment-audit`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(auditRes.status).toBe(200);

      const logs = auditRes.body.data as PaymentAuditLogDto[];
      expect(logs).toHaveLength(4);
      // Ordered newest first: refund success, waiter 403 rejection, owner verify success, invalid early refund rejection
      expect(logs[0]!.succeeded).toBe(true);
      expect(logs[0]!.newStatus).toBe(PaymentStatus.REFUNDED);
      expect(logs[0]!.refundReference).toBe('REFUND-UTR-9901');
      expect(logs[0]!.transactionReference).toBe('UTR-ORIG-55511');
      expect(logs[0]!.performedByStaffId).toBe(bistroAdminId);

      expect(logs[1]!.succeeded).toBe(false);
      expect(logs[1]!.performedByRole).toBe('WAITER');
      expect(logs[1]!.failureReason).toMatch(/OWNER or ADMIN/i);

      expect(logs[2]!.succeeded).toBe(true);
      expect(logs[2]!.newStatus).toBe(PaymentStatus.PAID);
      expect(logs[2]!.performedByStaffId).toBe(bistroOwnerId);

      expect(logs[3]!.succeeded).toBe(false);
      expect(logs[3]!.attemptedStatus).toBe(PaymentStatus.REFUNDED);
      expect(logs[3]!.previousStatus).toBe(PaymentStatus.PENDING);
    });

    it('serializes concurrent verification requests so only one succeeds and duplicate verification fails cleanly', async () => {
      const createRes = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `m42-conc-pay-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.CASH_AT_TABLE,
          items: [{ menuItemId: bistroChaiId, quantity: 1 }],
        });
      expect(createRes.status).toBe(201);
      const orderId = createRes.body.data.order.id as string;
      createdOrderIds.push(orderId);

      const [resA, resB] = await Promise.all([
        request(app)
          .patch(`/api/orders/${orderId}/payment`)
          .set('Authorization', `Bearer ${bistroOwnerToken}`)
          .send({ status: PaymentStatus.PAID, transactionReference: 'CASH-A' }),
        request(app)
          .patch(`/api/orders/${orderId}/payment`)
          .set('Authorization', `Bearer ${bistroWaiterToken}`)
          .send({ status: PaymentStatus.PAID, transactionReference: 'CASH-B' }),
      ]);

      const statuses = [resA.status, resB.status].sort();
      expect(statuses).toEqual([200, 400]);

      const auditRes = await request(app)
        .get(`/api/orders/${orderId}/payment-audit`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(auditRes.status).toBe(200);
      const logs = auditRes.body.data as PaymentAuditLogDto[];
      expect(logs).toHaveLength(2);
      expect(logs.filter((l) => l.succeeded)).toHaveLength(1);
      expect(logs.filter((l) => !l.succeeded)).toHaveLength(1);
    });
  });

  describe('Milestone 4.3 — JWT Algorithm Enforcement, Header-Only Customer Token & Socket Query Removal', () => {
    it('rejects unsigned alg=none or non-HS256 JWTs and blocks query-param customer order tokens', async () => {
      // Crafted alg=none token
      const headerB64 = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
        'base64url',
      );
      const payloadB64 = Buffer.from(
        JSON.stringify({
          sub: bistroOwnerId,
          restaurantId: '11111111-1111-1111-1111-111111111111',
          role: 'OWNER',
          email: 'owner@bistrogusto.example.com',
          exp: Math.floor(Date.now() / 1000) + 3600,
          iat: Math.floor(Date.now() / 1000),
        }),
      ).toString('base64url');
      const algNoneToken = `${headerB64}.${payloadB64}.`;

      const algNoneRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${algNoneToken}`);
      expect(algNoneRes.status).toBe(401);

      // HS384 token signed with secret must also be rejected when HS256 is pinned
      const hs384Token = jwt.sign(
        {
          sub: bistroOwnerId,
          restaurantId: '11111111-1111-1111-1111-111111111111',
          role: 'OWNER',
          email: 'owner@bistrogusto.example.com',
        },
        env.JWT_SECRET,
        { algorithm: 'HS384', issuer: 'restaurant-saas-api', expiresIn: '1h' },
      );
      const hs384Res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${hs384Token}`);
      expect(hs384Res.status).toBe(401);

      // Unknown restaurant or email returns generic INVALID_CREDENTIALS
      const unknownTenantRes = await request(app).post('/api/auth/login').send({
        restaurantSlug: 'nonexistent-restaurant-slug',
        email: 'nobody@example.com',
        password: 'WrongPassword123!',
      });
      expect(unknownTenantRes.status).toBe(401);
      expect(unknownTenantRes.body.error.code).toBe('INVALID_CREDENTIALS');

      // Socket.IO query.qrToken fallback removed (handshake.auth only)
      const httpServer = http.createServer(app);
      initSocketServer(httpServer);
      await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
      const address = httpServer.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${address.port}`;

      try {
        await expect(
          new Promise((resolve, reject) => {
            const client = ioClient(`${baseUrl}?qrToken=${encodeURIComponent(bistroTable1Qr)}`, {
              transports: ['websocket'],
              reconnection: false,
              forceNew: true,
            });
            client.on('connect', () => {
              client.close();
              resolve(true);
            });
            client.on('connect_error', (err) => {
              client.close();
              reject(err);
            });
          }),
        ).rejects.toThrow('UNAUTHORIZED');
      } finally {
        await closeSocketServer();
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
    });
  });
});
