import { Prisma } from '@prisma/client';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  type PublicMenuByQrResponseDto,
} from '@restaurant-saas/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { prisma } from '../../../config/prisma.js';
import { calculateOrderFinancials } from '../orderCalculations.js';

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

describe('Milestone 4.1 — Payment System Finalization', () => {
  describe('Decimal Financial Calculation & ROUND_HALF_UP Precision', () => {
    it('computes subtotal, tax, service charge, and total with ROUND_HALF_UP Decimal accuracy', () => {
      // 100.10 * 5% = 5.005 -> rounds half-up cleanly to 5.01
      const halfUpCase = calculateOrderFinancials(
        [
          {
            menuItemId: 'item-1',
            itemName: 'Test Plate',
            unitPrice: new Prisma.Decimal('100.10'),
            quantity: 1,
          },
        ],
        {
          taxEnabled: true,
          taxPercentage: new Prisma.Decimal('5.00'),
          serviceChargeEnabled: false,
          serviceChargePercentage: null,
        },
      );

      expect(halfUpCase.subtotal.toFixed(2)).toBe('100.10');
      expect(halfUpCase.taxAmount.toFixed(2)).toBe('5.01');
      expect(halfUpCase.serviceCharge.toFixed(2)).toBe('0.00');
      expect(halfUpCase.totalAmount.toFixed(2)).toBe('105.11');

      // Multi-item order with both 5.55% tax and 2.50% service charge
      const combinedCase = calculateOrderFinancials(
        [
          {
            menuItemId: 'item-a',
            itemName: 'Dish A',
            unitPrice: new Prisma.Decimal('19.99'),
            quantity: 3, // 59.97
          },
          {
            menuItemId: 'item-b',
            itemName: 'Dish B',
            unitPrice: new Prisma.Decimal('40.03'),
            quantity: 1, // 40.03 -> subtotal 100.00
          },
        ],
        {
          taxEnabled: true,
          taxPercentage: new Prisma.Decimal('5.55'),
          serviceChargeEnabled: true,
          serviceChargePercentage: new Prisma.Decimal('2.50'),
        },
      );

      expect(combinedCase.subtotal.toFixed(2)).toBe('100.00');
      expect(combinedCase.taxAmount.toFixed(2)).toBe('5.55');
      expect(combinedCase.serviceCharge.toFixed(2)).toBe('2.50');
      expect(combinedCase.totalAmount.toFixed(2)).toBe('108.05');
    });

    it('omits tax and service charge when disabled even if percentages exist', () => {
      const disabledCase = calculateOrderFinancials(
        [
          {
            menuItemId: 'item-1',
            itemName: 'Chai',
            unitPrice: new Prisma.Decimal('80.00'),
            quantity: 2,
          },
        ],
        {
          taxEnabled: false,
          taxPercentage: new Prisma.Decimal('18.00'),
          serviceChargeEnabled: false,
          serviceChargePercentage: new Prisma.Decimal('10.00'),
        },
      );

      expect(disabledCase.subtotal.toFixed(2)).toBe('160.00');
      expect(disabledCase.taxAmount.toFixed(2)).toBe('0.00');
      expect(disabledCase.serviceCharge.toFixed(2)).toBe('0.00');
      expect(disabledCase.totalAmount.toFixed(2)).toBe('160.00');
    });
  });

  describe('Pay at Counter, Cash at Table, Direct UPI & Settings Enforcement', () => {
    const app = createApp();

    let bistroOwnerToken = '';
    let bistroTable1Qr = '';
    let bistroPaneerId = '';
    let spiceTable1Qr = '';
    let spiceButterChickenId = '';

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
      const spice = await prisma.restaurant.findUniqueOrThrow({
        where: { slug: 'spice-villa' },
        include: {
          tables: { orderBy: { tableNumber: 'asc' } },
          menuItems: true,
        },
      });

      bistroTable1Qr = bistro.tables[0]!.qrToken;
      bistroPaneerId = bistro.menuItems.find((i) => i.name === 'Paneer Tikka')!.id;
      spiceTable1Qr = spice.tables[0]!.qrToken;
      spiceButterChickenId = spice.menuItems.find((i) => i.name === 'Butter Chicken')!.id;
    });

    afterAll(async () => {
      if (createdOrderIds.length > 0) {
        await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
      }
      await prisma.$disconnect();
    });

    it('creates PAY_AT_COUNTER, CASH_AT_TABLE, and UPI orders in PENDING state until verified by authorized staff', async () => {
      for (const method of [
        PaymentMethod.PAY_AT_COUNTER,
        PaymentMethod.CASH_AT_TABLE,
        PaymentMethod.UPI,
      ]) {
        const createRes = await request(app)
          .post(`/api/public/qr/${bistroTable1Qr}/orders`)
          .set('Idempotency-Key', `m41-method-${method}-${Date.now()}`)
          .send({
            paymentMethod: method,
            items: [{ menuItemId: bistroPaneerId, quantity: 1 }],
          });

        expect(createRes.status).toBe(201);
        const orderId = createRes.body.data.order.id as string;
        const orderToken = createRes.body.data.customerOrderToken as string;
        createdOrderIds.push(orderId);

        expect(createRes.body.data.order.paymentMethod).toBe(method);
        expect(createRes.body.data.order.paymentStatus).toBe(PaymentStatus.PENDING);
        expect(createRes.body.data.order.orderStatus).toBe(OrderStatus.NEW);
        expect(createRes.body.data.order.totalAmount).toBe('294.00'); // 280 + 5% tax

        // Fetching order again (simulating return from UPI app) never auto-verifies
        const customerGet = await request(app)
          .get(`/api/public/qr/${bistroTable1Qr}/orders/${orderId}`)
          .set('x-order-token', orderToken);
        expect(customerGet.status).toBe(200);
        expect(customerGet.body.data.paymentStatus).toBe(PaymentStatus.PENDING);

        // Staff verifies receipt manually
        const verifyRes = await request(app)
          .patch(`/api/orders/${orderId}/payment`)
          .set('Authorization', `Bearer ${bistroOwnerToken}`)
          .send({
            status: PaymentStatus.PAID,
            transactionReference: `REF-${method}-001`,
          });
        expect(verifyRes.status).toBe(200);
        expect(verifyRes.body.data.paymentStatus).toBe(PaymentStatus.PAID);
        expect(verifyRes.body.data.orderStatus).toBe(OrderStatus.NEW);

        // Customer immediately observes PAID status
        const customerAfterVerify = await request(app)
          .get(`/api/public/qr/${bistroTable1Qr}/orders/${orderId}`)
          .set('x-order-token', orderToken);
        expect(customerAfterVerify.status).toBe(200);
        expect(customerAfterVerify.body.data.paymentStatus).toBe(PaymentStatus.PAID);
      }
    });

    it('rejects UPI when disabled and validates UPI VPA format and payment toggle enforcement', async () => {
      // Spice Villa has allowUpi = false -> UPI rejected even on direct API POST
      const spiceMenuRes = await request(app).get(`/api/public/qr/${spiceTable1Qr}`);
      expect(spiceMenuRes.status).toBe(200);
      const spiceMenu = spiceMenuRes.body.data as PublicMenuByQrResponseDto;
      expect(spiceMenu.settings.allowUpi).toBe(false);
      expect(spiceMenu.settings.upiId).toBeNull();

      const spiceUpiAttempt = await request(app)
        .post(`/api/public/qr/${spiceTable1Qr}/orders`)
        .set('Idempotency-Key', `m41-spice-upi-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.UPI,
          items: [{ menuItemId: spiceButterChickenId, quantity: 1 }],
        });
      expect(spiceUpiAttempt.status).toBe(400);
      expect(spiceUpiAttempt.body.error.code).toBe('PAYMENT_METHOD_DISABLED');

      // Invalid UPI ID format rejected
      const badUpiRes = await request(app)
        .patch('/api/restaurant/settings')
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ upiId: 'not-a-valid-upi-handle' });
      expect(badUpiRes.status).toBe(400);
      expect(badUpiRes.body.error.code).toBe('VALIDATION_ERROR');

      // Temporarily disable CASH_AT_TABLE for Bistro Gusto, verify rejection, then restore
      try {
        const disableCash = await request(app)
          .patch('/api/restaurant/settings')
          .set('Authorization', `Bearer ${bistroOwnerToken}`)
          .send({ allowCashAtTable: false });
        expect(disableCash.status).toBe(200);

        const cashAttempt = await request(app)
          .post(`/api/public/qr/${bistroTable1Qr}/orders`)
          .set('Idempotency-Key', `m41-bistro-nocash-${Date.now()}`)
          .send({
            paymentMethod: PaymentMethod.CASH_AT_TABLE,
            items: [{ menuItemId: bistroPaneerId, quantity: 1 }],
          });
        expect(cashAttempt.status).toBe(400);
        expect(cashAttempt.body.error.code).toBe('PAYMENT_METHOD_DISABLED');
      } finally {
        await request(app)
          .patch('/api/restaurant/settings')
          .set('Authorization', `Bearer ${bistroOwnerToken}`)
          .send({ allowCashAtTable: true });
      }
    });

    it('ignores tampered client prices, totals, or paymentStatus fields on order creation', async () => {
      const spoofRes = await request(app)
        .post(`/api/public/qr/${bistroTable1Qr}/orders`)
        .set('Idempotency-Key', `m41-spoof-${Date.now()}`)
        .send({
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          subtotal: '1.00',
          taxAmount: '0.00',
          totalAmount: '1.00',
          paymentStatus: 'PAID',
          items: [
            {
              menuItemId: bistroPaneerId,
              quantity: 2,
              unitPrice: '0.50',
              totalPrice: '1.00',
            },
          ],
        });

      expect(spoofRes.status).toBe(201);
      const order = spoofRes.body.data.order;
      createdOrderIds.push(order.id as string);

      expect(order.subtotal).toBe('560.00');
      expect(order.taxAmount).toBe('28.00');
      expect(order.totalAmount).toBe('588.00');
      expect(order.paymentStatus).toBe(PaymentStatus.PENDING);
    });
  });
});
