import { OrderStatus, PaymentMethod, PaymentStatus } from '@restaurant-saas/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { prisma } from '../../../config/prisma.js';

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

describe('Milestone 2.3 — Order Management APIs', () => {
  const app = createApp();

  let bistroOwnerToken = '';
  let bistroKitchenToken = '';
  let bistroWaiterToken = '';
  let spiceOwnerToken = '';

  let bistroId = '';
  let bistroTable1Qr = '';
  let bistroTable2Qr = '';
  let spiceTable1Id = '';
  let spiceTable1Qr = '';

  let bistroItemPaneerId = '';
  let bistroItemChaiId = '';
  let spiceItemButterChickenId = '';

  const createdOrderIds: string[] = [];
  const createdItemIds: string[] = [];

  beforeAll(async () => {
    bistroOwnerToken = await loginAs(app, 'bistro-gusto', 'owner@bistrogusto.example.com');
    bistroKitchenToken = await loginAs(app, 'bistro-gusto', 'kitchen@bistrogusto.example.com');
    bistroWaiterToken = await loginAs(app, 'bistro-gusto', 'waiter@bistrogusto.example.com');
    spiceOwnerToken = await loginAs(app, 'spice-villa', 'owner@spicevilla.example.com');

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

    bistroId = bistro.id;
    bistroTable1Qr = bistro.tables[0]!.qrToken;
    bistroTable2Qr = bistro.tables[1]!.qrToken;
    spiceTable1Id = spice.tables[0]!.id;
    spiceTable1Qr = spice.tables[0]!.qrToken;

    bistroItemPaneerId = bistro.menuItems.find((i) => i.name === 'Paneer Tikka')!.id;
    bistroItemChaiId = bistro.menuItems.find((i) => i.name === 'Masala Chai')!.id;
    spiceItemButterChickenId = spice.menuItems.find((i) => i.name === 'Butter Chicken')!.id;
  });

  afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    if (createdItemIds.length > 0) {
      await prisma.menuItem.deleteMany({ where: { id: { in: createdItemIds } } });
    }
    await prisma.$disconnect();
  });

  describe('Order Creation, Backend Pricing & Snapshots', () => {
    it('calculates prices and taxes strictly on the backend and ignores spoofed client totals', async () => {
      const idempotencyKey = `order-bistro-calc-${Date.now()}`;

      // Paneer Tikka = 280.00 * 2 = 560.00; Masala Chai = 80.00 * 1 = 80.00 -> subtotal = 640.00
      // Bistro Gusto tax = 5% -> 32.00; serviceCharge = 0.00; total = 672.00
      const res = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', idempotencyKey)
        .send({
          paymentMethod: PaymentMethod.UPI,
          subtotal: '1.00',
          totalAmount: '1.00',
          specialInstructions: 'Less spicy',
          items: [
            { menuItemId: bistroItemPaneerId, quantity: 2, unitPrice: '0.01' },
            { menuItemId: bistroItemChaiId, quantity: 1 },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.deduplicated).toBe(false);

      const order = res.body.data.order;
      createdOrderIds.push(order.id as string);

      expect(order.restaurantId).toBe(bistroId);
      expect(order.orderStatus).toBe(OrderStatus.NEW);
      expect(order.paymentStatus).toBe(PaymentStatus.PENDING);
      expect(order.paymentMethod).toBe(PaymentMethod.UPI);
      expect(order.subtotal).toBe('640.00');
      expect(order.taxAmount).toBe('32.00');
      expect(order.serviceCharge).toBe('0.00');
      expect(order.totalAmount).toBe('672.00');
      expect(order.items).toHaveLength(2);
      expect(order.payments).toHaveLength(1);
      expect(order.payments[0].amount).toBe('672.00');
      expect(order.payments[0].status).toBe(PaymentStatus.PENDING);
    });

    it('enforces restaurant payment settings and calculates both tax and service charge for Spice Villa', async () => {
      // Spice Villa has allowUpi = false -> UPI rejected
      const rejectedUpi = await request(app)
        .post(`/api/public/qr/${spiceTable1Qr}/orders`)
        .set('Idempotency-Key', `spice-upi-deny-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.UPI,
          items: [{ menuItemId: spiceItemButterChickenId, quantity: 1 }],
        });

      expect(rejectedUpi.status).toBe(400);
      expect(rejectedUpi.body.error.code).toBe('PAYMENT_METHOD_DISABLED');

      // Butter Chicken = 390.00; 5% tax = 19.50; 5% service charge = 19.50 -> total = 429.00
      const okRes = await request(app)
        .post(`/api/public/qr/${spiceTable1Qr}/orders`)
        .set('Idempotency-Key', `spice-cash-ok-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.CASH_AT_TABLE,
          items: [{ menuItemId: spiceItemButterChickenId, quantity: 1 }],
        });

      expect(okRes.status).toBe(201);
      const order = okRes.body.data.order;
      createdOrderIds.push(order.id as string);
      expect(order.subtotal).toBe('390.00');
      expect(order.taxAmount).toBe('19.50');
      expect(order.serviceCharge).toBe('19.50');
      expect(order.totalAmount).toBe('429.00');
    });

    it('preserves item name and unitPrice snapshots even if menu item price changes later', async () => {
      const bistro = await prisma.restaurant.findUniqueOrThrow({
        where: { slug: 'bistro-gusto' },
        include: { menuCategories: true },
      });
      const tempItem = await prisma.menuItem.create({
        data: {
          restaurantId: bistro.id,
          categoryId: bistro.menuCategories[0]!.id,
          name: `Seasonal Soup ${Date.now()}`,
          price: '150.00',
          isAvailable: true,
        },
      });
      createdItemIds.push(tempItem.id);

      const orderRes = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `snapshot-test-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: tempItem.id, quantity: 1 }],
        });

      expect(orderRes.status).toBe(201);
      const orderId = orderRes.body.data.order.id as string;
      createdOrderIds.push(orderId);

      // Update menu item name & price later
      await prisma.menuItem.update({
        where: { id: tempItem.id },
        data: { name: 'Renamed Expensive Soup', price: '999.00' },
      });

      const fetched = await request(app)
        .get(`/api/orders/${orderId}`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);

      expect(fetched.status).toBe(200);
      expect(fetched.body.data.items[0].itemName).toBe(tempItem.name);
      expect(fetched.body.data.items[0].unitPrice).toBe('150.00');
    });

    it('rejects unavailable items and cross-restaurant tables or menu items', async () => {
      const crossItemOrder = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `cross-item-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: spiceItemButterChickenId, quantity: 1 }],
        });
      expect(crossItemOrder.status).toBe(404);
      expect(crossItemOrder.body.error.code).toBe('MENU_ITEM_NOT_FOUND');

      const crossTableStaffOrder = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${bistroWaiterToken}`)
        .send({
          tableId: spiceTable1Id,
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroItemChaiId, quantity: 1 }],
        });
      expect(crossTableStaffOrder.status).toBe(404);
      expect(crossTableStaffOrder.body.error.code).toBe('TABLE_NOT_FOUND');

      // Unavailable item check
      const bistro = await prisma.restaurant.findUniqueOrThrow({
        where: { slug: 'bistro-gusto' },
        include: { menuCategories: true },
      });
      const unavail = await prisma.menuItem.create({
        data: {
          restaurantId: bistro.id,
          categoryId: bistro.menuCategories[0]!.id,
          name: `Sold Out Special ${Date.now()}`,
          price: '120.00',
          isAvailable: false,
        },
      });
      createdItemIds.push(unavail.id);

      const unavailOrder = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `unavail-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: unavail.id, quantity: 1 }],
        });
      expect(unavailOrder.status).toBe(409);
      expect(unavailOrder.body.error.code).toBe('MENU_ITEM_UNAVAILABLE');
    });
  });

  describe('Duplicate Order Prevention (Idempotency Keys)', () => {
    it('requires idempotency key on customer submissions and deduplicates sequential & concurrent retries', async () => {
      const missingKey = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroItemChaiId, quantity: 1 }],
        });
      expect(missingKey.status).toBe(400);
      expect(missingKey.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');

      const sharedKey = `concurrent-idem-${Date.now()}`;
      const [resA, resB] = await Promise.all([
        request(app)
          .post(`/api/public/qr/${bistroTable1Qr}/orders`)
          .set('Idempotency-Key', sharedKey)
          .send({
            paymentMethod: PaymentMethod.PAY_AT_COUNTER,
            items: [{ menuItemId: bistroItemChaiId, quantity: 1 }],
          }),
        request(app)
          .post(`/api/public/qr/${bistroTable1Qr}/orders`)
          .set('Idempotency-Key', sharedKey)
          .send({
            paymentMethod: PaymentMethod.PAY_AT_COUNTER,
            items: [{ menuItemId: bistroItemChaiId, quantity: 1 }],
          }),
      ]);

      expect([200, 201]).toContain(resA.status);
      expect([200, 201]).toContain(resB.status);
      expect(resA.body.data.order.id).toBe(resB.body.data.order.id);
      createdOrderIds.push(resA.body.data.order.id as string);

      // Sequential retry returns 200 with deduplicated: true
      const retry = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', sharedKey)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroItemChaiId, quantity: 1 }],
        });
      expect(retry.status).toBe(200);
      expect(retry.body.data.deduplicated).toBe(true);
      expect(retry.body.data.order.id).toBe(resA.body.data.order.id);

      // Reusing same key for a different table -> 409 IDEMPOTENCY_CONFLICT
      const conflict = await request(app)
        .post(`/api/public/qr/${bistroTable2Qr}/orders`)
        .set('Idempotency-Key', sharedKey)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroItemChaiId, quantity: 1 }],
        });
      expect(conflict.status).toBe(409);
      expect(conflict.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
    });
  });

  describe('Status Transitions, Cancellation, Payment & Tenant Isolation', () => {
    it('enforces valid kitchen status transitions independently from payment verification', async () => {
      const createRes = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `lifecycle-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroItemChaiId, quantity: 2 }],
        });
      expect(createRes.status).toBe(201);
      const orderId = createRes.body.data.order.id as string;
      const customerOrderToken = createRes.body.data.customerOrderToken as string;
      expect(typeof customerOrderToken).toBe('string');
      createdOrderIds.push(orderId);

      // Cross-tenant order fetch blocked
      const crossFetch = await request(app)
        .get(`/api/orders/${orderId}`)
        .set('Authorization', `Bearer ${spiceOwnerToken}`);
      expect(crossFetch.status).toBe(404);

      // Customer public lookup works for own table QR + ephemeral token, blocked for Table 2 QR
      const ownTableGet = await request(app)
        .get(`/api/public/qr/${bistroTable1Qr}/orders/${orderId}`)
        .set('x-order-token', customerOrderToken);
      expect(ownTableGet.status).toBe(200);

      const otherTableGet = await request(app)
        .get(`/api/public/qr/${bistroTable2Qr}/orders/${orderId}`)
        .set('x-order-token', customerOrderToken);
      expect(otherTableGet.status).toBe(403);

      // Waiter cannot move NEW -> ACCEPTED
      const waiterAccept = await request(app)
        .patch(`/api/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${bistroWaiterToken}`)
        .send({ orderStatus: OrderStatus.ACCEPTED });
      expect(waiterAccept.status).toBe(403);

      // Invalid transition NEW -> READY blocked
      const skipToReady = await request(app)
        .patch(`/api/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${bistroKitchenToken}`)
        .send({ orderStatus: OrderStatus.READY });
      expect(skipToReady.status).toBe(400);
      expect(skipToReady.body.error.code).toBe('INVALID_STATUS_TRANSITION');

      // Valid sequence: NEW -> ACCEPTED -> PREPARING -> READY -> SERVED
      for (const nextStatus of [OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY]) {
        const res = await request(app)
          .patch(`/api/orders/${orderId}/status`)
          .set('Authorization', `Bearer ${bistroKitchenToken}`)
          .send({ orderStatus: nextStatus });
        expect(res.status).toBe(200);
        expect(res.body.data.orderStatus).toBe(nextStatus);
        expect(res.body.data.paymentStatus).toBe(PaymentStatus.PENDING);
      }

      const servedRes = await request(app)
        .patch(`/api/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${bistroWaiterToken}`)
        .send({ orderStatus: OrderStatus.SERVED });
      expect(servedRes.status).toBe(200);
      expect(servedRes.body.data.orderStatus).toBe(OrderStatus.SERVED);
      expect(servedRes.body.data.paymentStatus).toBe(PaymentStatus.PENDING);

      // Kitchen cannot verify payments
      const kitchenPay = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${bistroKitchenToken}`)
        .send({ status: PaymentStatus.PAID });
      expect(kitchenPay.status).toBe(403);

      // Waiter/Owner marks payment PAID without altering SERVED orderStatus
      const paidRes = await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${bistroWaiterToken}`)
        .send({ status: PaymentStatus.PAID, transactionReference: 'COUNTER-RCPT-101' });
      expect(paidRes.status).toBe(200);
      expect(paidRes.body.data.paymentStatus).toBe(PaymentStatus.PAID);
      expect(paidRes.body.data.orderStatus).toBe(OrderStatus.SERVED);
      expect(paidRes.body.data.payments[0].verifiedByStaffId).toBeTruthy();
      expect(paidRes.body.data.payments[0].transactionReference).toBe('COUNTER-RCPT-101');

      // Cannot cancel SERVED order
      const cancelServed = await request(app)
        .post(`/api/orders/${orderId}/cancel`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(cancelServed.status).toBe(400);
    });

    it('enforces cancellation authorization by role and preparation stage', async () => {
      const createRes = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `cancel-auth-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          items: [{ menuItemId: bistroItemChaiId, quantity: 1 }],
        });
      const orderId = createRes.body.data.order.id as string;
      createdOrderIds.push(orderId);

      // Kitchen cannot cancel
      const kitchenCancel = await request(app)
        .post(`/api/orders/${orderId}/cancel`)
        .set('Authorization', `Bearer ${bistroKitchenToken}`);
      expect(kitchenCancel.status).toBe(403);

      // Advance to PREPARING
      await request(app)
        .patch(`/api/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${bistroKitchenToken}`)
        .send({ orderStatus: OrderStatus.ACCEPTED });
      await request(app)
        .patch(`/api/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${bistroKitchenToken}`)
        .send({ orderStatus: OrderStatus.PREPARING });

      // Waiter cannot cancel once PREPARING
      const waiterLateCancel = await request(app)
        .post(`/api/orders/${orderId}/cancel`)
        .set('Authorization', `Bearer ${bistroWaiterToken}`);
      expect(waiterLateCancel.status).toBe(403);

      // Owner can cancel PREPARING order
      const ownerCancel = await request(app)
        .post(`/api/orders/${orderId}/cancel`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(ownerCancel.status).toBe(200);
      expect(ownerCancel.body.data.orderStatus).toBe(OrderStatus.CANCELLED);
    });
  });
});
