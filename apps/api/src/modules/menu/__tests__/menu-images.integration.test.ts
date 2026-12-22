import fs from 'node:fs/promises';
import path from 'node:path';
import type { MenuItemDto, PublicMenuByQrResponseDto } from '@restaurant-saas/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { prisma } from '../../../config/prisma.js';
import { UPLOADS_ROOT_DIR } from '../menuImageStorage.js';

const SEED_DEV_PASSWORD = 'DevPassword123!';

// Minimal 1x1 valid WebP (RIFF....WEBP header + VP8L chunk)
const VALID_TINY_WEBP_BASE64 = 'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=';

describe('Menu Images Storage, Validation, Upload & Tenant Isolation', () => {
  const app = createApp({
    rateLimits: { loginMax: 200, publicOrderMax: 200, publicReadMax: 500 },
  });

  let bistroId = '';
  let bistroAdminToken = '';
  let bistroKitchenToken = '';
  let bistroQrToken = '';
  let spiceQrToken = '';
  const uploadedFilesToClean: string[] = [];

  beforeAll(async () => {
    const [bistroAdmin, bistroKitchen, bistro, spice] = await Promise.all([
      request(app).post('/api/auth/login').send({
        restaurantSlug: 'bistro-gusto',
        email: 'admin@bistrogusto.example.com',
        password: SEED_DEV_PASSWORD,
      }),
      request(app).post('/api/auth/login').send({
        restaurantSlug: 'bistro-gusto',
        email: 'kitchen@bistrogusto.example.com',
        password: SEED_DEV_PASSWORD,
      }),
      prisma.restaurant.findUniqueOrThrow({
        where: { slug: 'bistro-gusto' },
        include: { tables: { take: 1, orderBy: { tableNumber: 'asc' } } },
      }),
      prisma.restaurant.findUniqueOrThrow({
        where: { slug: 'spice-villa' },
        include: { tables: { take: 1, orderBy: { tableNumber: 'asc' } } },
      }),
    ]);

    bistroAdminToken = bistroAdmin.body.data.accessToken as string;
    bistroKitchenToken = bistroKitchen.body.data.accessToken as string;
    bistroId = bistro.id;
    bistroQrToken = bistro.tables[0]!.qrToken;
    spiceQrToken = spice.tables[0]!.qrToken;
  });

  afterAll(async () => {
    for (const relPath of uploadedFilesToClean) {
      const stripped = relPath.replace(/^\/uploads\//, '');
      const fullPath = path.resolve(UPLOADS_ROOT_DIR, stripped);
      await fs.rm(fullPath, { force: true });
    }
  });

  it('serves restaurant-scoped WebP image URLs per tenant via public QR menu without cross-restaurant mixing', async () => {
    const [bistroRes, spiceRes] = await Promise.all([
      request(app).get(`/api/public/qr/${bistroQrToken}`),
      request(app).get(`/api/public/qr/${spiceQrToken}`),
    ]);

    expect(bistroRes.status).toBe(200);
    expect(spiceRes.status).toBe(200);

    const bistroData = bistroRes.body.data as PublicMenuByQrResponseDto;
    const spiceData = spiceRes.body.data as PublicMenuByQrResponseDto;

    const bistroItems = bistroData.categories.flatMap((c) => c.items);
    const spiceItems = spiceData.categories.flatMap((c) => c.items);

    const bistroWithImages = bistroItems.filter((i) => i.imageUrl !== null);
    expect(bistroWithImages.length).toBe(8);
    expect(
      bistroWithImages.every((i) => i.imageUrl?.startsWith('/images/menu/bistro-gusto/')),
    ).toBe(true);

    const oldMonk = bistroItems.find((i) => i.name === 'Old Monk');
    if (oldMonk) {
      expect(oldMonk.imageUrl).toBeNull();
    }

    expect(spiceItems.length).toBe(9);
    expect(spiceItems.every((i) => i.imageUrl?.startsWith('/images/menu/spice-villa/'))).toBe(true);
  });

  it('enforces RBAC & magic-byte validation on image upload and preserves imageUrl on item edits', async () => {
    // Unauthenticated upload blocked
    const unauthRes = await request(app).post('/api/menu/images/upload').send({
      fileName: 'dish.webp',
      mimeType: 'image/webp',
      dataBase64: VALID_TINY_WEBP_BASE64,
    });
    expect(unauthRes.status).toBe(401);

    // Kitchen role blocked from menu image upload
    const kitchenRes = await request(app)
      .post('/api/menu/images/upload')
      .set('Authorization', `Bearer ${bistroKitchenToken}`)
      .send({
        fileName: 'dish.webp',
        mimeType: 'image/webp',
        dataBase64: VALID_TINY_WEBP_BASE64,
      });
    expect(kitchenRes.status).toBe(403);

    // Spoofed non-image bytes rejected
    const spoofedRes = await request(app)
      .post('/api/menu/images/upload')
      .set('Authorization', `Bearer ${bistroAdminToken}`)
      .send({
        fileName: 'evil.webp',
        mimeType: 'image/webp',
        dataBase64: Buffer.from('not-a-real-webp-file-payload').toString('base64'),
      });
    expect(spoofedRes.status).toBe(400);
    expect(spoofedRes.body.error.code).toBe('INVALID_IMAGE_FILE');

    // Valid WebP upload succeeds in restaurant-specific folder
    const uploadRes = await request(app)
      .post('/api/menu/images/upload')
      .set('Authorization', `Bearer ${bistroAdminToken}`)
      .send({
        fileName: 'Special Dish.webp',
        mimeType: 'image/webp',
        dataBase64: VALID_TINY_WEBP_BASE64,
      });
    expect(uploadRes.status).toBe(201);
    const relativePath = uploadRes.body.data.relativePath as string;
    expect(relativePath.startsWith(`/uploads/menu/${bistroId}/special-dish-`)).toBe(true);
    uploadedFilesToClean.push(relativePath);

    // Static endpoint serves uploaded file with CORP header
    const staticRes = await request(app).get(relativePath);
    expect(staticRes.status).toBe(200);
    expect(staticRes.headers['cross-origin-resource-policy']).toBe('cross-origin');

    // Editing a seeded item without touching imageUrl preserves existing imageUrl
    const itemsRes = await request(app)
      .get('/api/menu/items')
      .set('Authorization', `Bearer ${bistroAdminToken}`);
    const paneerTikka = (itemsRes.body.data as MenuItemDto[]).find(
      (i) => i.name === 'Paneer Tikka',
    )!;
    const originalUrl = paneerTikka.imageUrl;
    expect(originalUrl).toBe('/images/menu/bistro-gusto/paneer-tikka.webp');

    const patchRes = await request(app)
      .patch(`/api/menu/items/${paneerTikka.id}`)
      .set('Authorization', `Bearer ${bistroAdminToken}`)
      .send({ price: paneerTikka.price });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.imageUrl).toBe(originalUrl);
  });
});
