import fs from 'node:fs';
import path from 'node:path';
import { PaymentMethod } from '@restaurant-saas/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { DEV_FALLBACK_JWT_SECRET, validateEnvironment } from '../config/env.js';
import { prisma } from '../config/prisma.js';

const SEED_DEV_PASSWORD = 'DevPassword123!';

async function loginAs(
  app: ReturnType<typeof createApp>,
  restaurantSlug: string,
  email: string,
): Promise<{ accessToken: string; restaurantId: string }> {
  const res = await request(app).post('/api/auth/login').send({
    restaurantSlug,
    email,
    password: SEED_DEV_PASSWORD,
  });
  expect(res.status).toBe(200);
  return {
    accessToken: res.body.data.accessToken as string,
    restaurantId: res.body.data.restaurant.id as string,
  };
}

describe('Milestone 4.4 — API, Database & Environment Security Audit', () => {
  const app = createApp();

  let bistroOwnerToken = '';
  let bistroCategoryId = '';
  let bistroTable1Qr = '';
  let spiceRestaurantId = '';

  beforeAll(async () => {
    const bistroAuth = await loginAs(app, 'bistro-gusto', 'owner@bistrogusto.example.com');
    const spiceAuth = await loginAs(app, 'spice-villa', 'owner@spicevilla.example.com');

    bistroOwnerToken = bistroAuth.accessToken;
    spiceRestaurantId = spiceAuth.restaurantId;

    const bistro = await prisma.restaurant.findUniqueOrThrow({
      where: { slug: 'bistro-gusto' },
      include: {
        menuCategories: { orderBy: { displayOrder: 'asc' } },
        tables: { orderBy: { tableNumber: 'asc' } },
      },
    });
    bistroCategoryId = bistro.menuCategories[0]!.id;
    bistroTable1Qr = bistro.tables[0]!.qrToken;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rejects non-HTTP URL schemes (javascript:/data:), malformed JSON, oversized payloads, invalid UUIDs, and malformed QR tokens', async () => {
    const jsLogoRes = await request(app)
      .patch('/api/restaurant')
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({ logoUrl: 'javascript:alert(1)' });
    expect(jsLogoRes.status).toBe(400);
    expect(jsLogoRes.body.error.code).toBe('VALIDATION_ERROR');

    const dataItemImgRes = await request(app)
      .post('/api/menu/items')
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({
        categoryId: bistroCategoryId,
        name: 'XSS Test Dish',
        price: 100,
        imageUrl: 'data:text/html,<script>alert(1)</script>',
      });
    expect(dataItemImgRes.status).toBe(400);
    expect(dataItemImgRes.body.error.code).toBe('VALIDATION_ERROR');

    // Malformed JSON -> 400 INVALID_JSON (never 500)
    const malformedJsonRes = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "bad-json"');
    expect(malformedJsonRes.status).toBe(400);
    expect(malformedJsonRes.body.error.code).toBe('INVALID_JSON');

    // Oversized body (> 256kb) -> 413 PAYLOAD_TOO_LARGE
    const largePayloadRes = await request(app)
      .patch('/api/restaurant')
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({ description: 'x'.repeat(300 * 1024) });
    expect(largePayloadRes.status).toBe(413);
    expect(largePayloadRes.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    // Invalid UUID param -> 400 VALIDATION_ERROR
    const invalidOrderParam = await request(app)
      .get('/api/orders/not-a-valid-uuid')
      .set('Authorization', `Bearer ${bistroOwnerToken}`);
    expect(invalidOrderParam.status).toBe(400);
    expect(invalidOrderParam.body.error.code).toBe('VALIDATION_ERROR');

    // Malformed QR token containing disallowed characters -> 400
    const badQrRes = await request(app).get('/api/public/qr/invalid%20qr%20token!@%23$');
    expect(badQrRes.status).toBe(400);
    expect(badQrRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('blocks restaurantId spoofing via body or query with 403 TENANT_ACCESS_DENIED', async () => {
    const spoofBodyRes = await request(app)
      .post('/api/menu/categories')
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({ restaurantId: spiceRestaurantId, name: 'Spoofed Tenant Cat' });
    expect(spoofBodyRes.status).toBe(403);
    expect(spoofBodyRes.body.error.code).toBe('TENANT_ACCESS_DENIED');

    const spoofQueryRes = await request(app)
      .get(`/api/orders?restaurantId=${encodeURIComponent(spiceRestaurantId)}`)
      .set('Authorization', `Bearer ${bistroOwnerToken}`);
    expect(spoofQueryRes.status).toBe(403);
    expect(spoofQueryRes.body.error.code).toBe('TENANT_ACCESS_DENIED');

    const spoofOrderBody = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${bistroOwnerToken}`)
      .send({
        restaurantId: spiceRestaurantId,
        tableId: '11111111-1111-1111-1111-111111111111',
        paymentMethod: PaymentMethod.PAY_AT_COUNTER,
        items: [{ menuItemId: '11111111-1111-1111-1111-111111111111', quantity: 1 }],
      });
    expect(spoofOrderBody.status).toBe(403);
    expect(spoofOrderBody.body.error.code).toBe('TENANT_ACCESS_DENIED');
  });

  it('sets hardened security headers, hides x-powered-by, and enforces public QR read rate limiting', async () => {
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.headers['x-powered-by']).toBeUndefined();
    expect(healthRes.headers['x-content-type-options']).toBe('nosniff');
    expect(healthRes.headers['referrer-policy']).toBe('no-referrer');
    expect(healthRes.headers['content-security-policy']).toContain("default-src 'none'");

    const throttledApp = createApp({
      rateLimits: {
        publicReadWindowMs: 60_000,
        publicReadMax: 2,
      },
    });

    expect((await request(throttledApp).get(`/api/public/qr/${bistroTable1Qr}`)).status).toBe(200);
    expect((await request(throttledApp).get(`/api/public/qr/${bistroTable1Qr}`)).status).toBe(200);
    const limited = await request(throttledApp).get(`/api/public/qr/${bistroTable1Qr}`);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('enforces strong production secrets and validates .gitignore/.env.example hygiene', () => {
    // Missing JWT_SECRET in production -> throws
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/prod',
        CLIENT_URL: 'https://app.example.com',
      }),
    ).toThrow(/JWT_SECRET is required in production/i);

    // Dev fallback or .env.example placeholder in production -> throws
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/prod',
        CLIENT_URL: 'https://app.example.com',
        JWT_SECRET: DEV_FALLBACK_JWT_SECRET,
      }),
    ).toThrow(/cannot use a development\/placeholder or weak secret/i);

    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/prod',
        CLIENT_URL: 'https://app.example.com',
        JWT_SECRET: 'replace_with_a_strong_random_secret_at_least_32_chars',
      }),
    ).toThrow(/cannot use a development\/placeholder or weak secret/i);

    // Low-entropy repeated secret -> throws
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/prod',
        CLIENT_URL: 'https://app.example.com',
        JWT_SECRET: 'a'.repeat(48),
      }),
    ).toThrow(/weak secret/i);

    // Missing CLIENT_URL in production -> throws
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/prod',
        JWT_SECRET: 'S7p!9vQ2#xL8zR4mN6wK1cF3bH5jT0yP9qD2eV8n',
      }),
    ).toThrow(/CLIENT_URL must be explicitly configured in production/i);

    // Valid strong production configuration passes
    const validProd = validateEnvironment({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/prod',
      CLIENT_URL: 'https://app.example.com',
      JWT_SECRET: 'S7p!9vQ2#xL8zR4mN6wK1cF3bH5jT0yP9qD2eV8n',
    });
    expect(validProd.isProduction).toBe(true);

    // Verify .gitignore ignores .env and .env.example contains placeholders only
    const repoRoot = path.resolve(process.cwd(), '../..');
    const gitignore = fs.readFileSync(path.join(repoRoot, '.gitignore'), 'utf8');
    const envExample = fs.readFileSync(path.join(repoRoot, '.env.example'), 'utf8');
    expect(gitignore).toContain('.env');
    expect(envExample).toContain('your_password');
    expect(envExample).toContain('replace_with_a_strong_random_secret');
  });
});
