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

describe('Milestone 2.2 — Restaurant, Menu, Table & QR Lookup APIs', () => {
  const app = createApp();

  let bistroOwnerToken = '';
  let bistroKitchenToken = '';
  let bistroWaiterToken = '';
  let spiceOwnerToken = '';

  let bistroCategoryId = '';
  let spiceCategoryId = '';
  let bistroTableQr = '';
  let spiceTableQr = '';

  const createdCategoryIds: string[] = [];
  const createdItemIds: string[] = [];
  const createdTableIds: string[] = [];

  let originalBistroDescription: string | null = null;
  let originalSpiceAllowUpi = false;

  beforeAll(async () => {
    bistroOwnerToken = await loginAs(app, 'bistro-gusto', 'owner@bistrogusto.example.com');
    bistroKitchenToken = await loginAs(app, 'bistro-gusto', 'kitchen@bistrogusto.example.com');
    bistroWaiterToken = await loginAs(app, 'bistro-gusto', 'waiter@bistrogusto.example.com');
    spiceOwnerToken = await loginAs(app, 'spice-villa', 'owner@spicevilla.example.com');

    const bistro = await prisma.restaurant.findUniqueOrThrow({
      where: { slug: 'bistro-gusto' },
      include: {
        menuCategories: { orderBy: { displayOrder: 'asc' } },
        tables: { orderBy: { tableNumber: 'asc' } },
      },
    });
    const spice = await prisma.restaurant.findUniqueOrThrow({
      where: { slug: 'spice-villa' },
      include: {
        settings: true,
        menuCategories: { orderBy: { displayOrder: 'asc' } },
        tables: { orderBy: { tableNumber: 'asc' } },
      },
    });

    originalBistroDescription = bistro.description;
    originalSpiceAllowUpi = spice.settings?.allowUpi ?? false;
    bistroCategoryId = bistro.menuCategories[0]!.id;
    spiceCategoryId = spice.menuCategories[0]!.id;
    bistroTableQr = bistro.tables[0]!.qrToken;
    spiceTableQr = spice.tables[0]!.qrToken;
  });

  afterAll(async () => {
    if (createdItemIds.length > 0) {
      await prisma.menuItem.deleteMany({ where: { id: { in: createdItemIds } } });
    }
    if (createdCategoryIds.length > 0) {
      await prisma.menuCategory.deleteMany({ where: { id: { in: createdCategoryIds } } });
    }
    if (createdTableIds.length > 0) {
      await prisma.table.deleteMany({ where: { id: { in: createdTableIds } } });
    }
    await prisma.restaurant.update({
      where: { slug: 'bistro-gusto' },
      data: { description: originalBistroDescription },
    });
    const spice = await prisma.restaurant.findUniqueOrThrow({ where: { slug: 'spice-villa' } });
    await prisma.restaurantSettings.update({
      where: { restaurantId: spice.id },
      data: { allowUpi: originalSpiceAllowUpi, upiId: null },
    });
    await prisma.$disconnect();
  });

  describe('Restaurant Details & Settings', () => {
    it('returns restaurant profile and settings scoped to authenticated tenant', async () => {
      const bistroRes = await request(app)
        .get('/api/restaurant')
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(bistroRes.status).toBe(200);
      expect(bistroRes.body.data.restaurant.slug).toBe('bistro-gusto');
      expect(bistroRes.body.data.settings.allowUpi).toBe(true);

      const spiceRes = await request(app)
        .get('/api/restaurant/settings')
        .set('Authorization', `Bearer ${spiceOwnerToken}`);
      expect(spiceRes.status).toBe(200);
      expect(spiceRes.body.data.allowUpi).toBe(false);
      expect(spiceRes.body.data.serviceChargeEnabled).toBe(true);
    });

    it('restricts profile and settings mutations to OWNER and ADMIN', async () => {
      const kitchenUpdate = await request(app)
        .patch('/api/restaurant')
        .set('Authorization', `Bearer ${bistroKitchenToken}`)
        .send({ description: 'Unauthorized update' });
      expect(kitchenUpdate.status).toBe(403);

      const waiterSettingsUpdate = await request(app)
        .patch('/api/restaurant/settings')
        .set('Authorization', `Bearer ${bistroWaiterToken}`)
        .send({ allowPayAtCounter: false });
      expect(waiterSettingsUpdate.status).toBe(403);

      const ownerUpdate = await request(app)
        .patch('/api/restaurant')
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ description: 'Updated contemporary North Indian kitchen.' });
      expect(ownerUpdate.status).toBe(200);
      expect(ownerUpdate.body.data.restaurant.description).toBe(
        'Updated contemporary North Indian kitchen.',
      );
    });

    it('validates settings invariants (UPI requires upiId, percentages 0..100)', async () => {
      const missingUpiId = await request(app)
        .patch('/api/restaurant/settings')
        .set('Authorization', `Bearer ${spiceOwnerToken}`)
        .send({ allowUpi: true });
      expect(missingUpiId.status).toBe(400);
      expect(missingUpiId.body.error.code).toBe('VALIDATION_ERROR');

      const invalidPct = await request(app)
        .patch('/api/restaurant/settings')
        .set('Authorization', `Bearer ${spiceOwnerToken}`)
        .send({ taxPercentage: 120 });
      expect(invalidPct.status).toBe(400);
    });
  });

  describe('Menu Categories & Items CRUD with Tenant Isolation', () => {
    it('lists only the authenticated restaurant categories and items', async () => {
      const bistroCategories = await request(app)
        .get('/api/menu/categories')
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(bistroCategories.status).toBe(200);
      const bistroNames = (bistroCategories.body.data as Array<{ name: string }>).map(
        (c) => c.name,
      );
      expect(bistroNames).toContain('Starters');
      expect(bistroNames).not.toContain('Appetizers');

      const crossFilter = await request(app)
        .get(`/api/menu/items?categoryId=${spiceCategoryId}`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(crossFilter.status).toBe(404);
      expect(crossFilter.body.error.code).toBe('CATEGORY_NOT_FOUND');
    });

    it('performs full category and item CRUD while preventing cross-tenant access', async () => {
      const uniqueSuffix = Date.now();
      const createCat = await request(app)
        .post('/api/menu/categories')
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({
          name: `Specials ${uniqueSuffix}`,
          description: 'Chef weekend specials',
          displayOrder: 10,
        });
      expect(createCat.status).toBe(201);
      const newCategoryId = createCat.body.data.id as string;
      createdCategoryIds.push(newCategoryId);

      // Duplicate category name in same restaurant -> 409
      const dupCat = await request(app)
        .post('/api/menu/categories')
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ name: `Specials ${uniqueSuffix}` });
      expect(dupCat.status).toBe(409);
      expect(dupCat.body.error.code).toBe('DUPLICATE_CATEGORY');

      // Cross-tenant update on Bistro category by Spice Villa OWNER -> 404
      const crossUpdateCat = await request(app)
        .patch(`/api/menu/categories/${newCategoryId}`)
        .set('Authorization', `Bearer ${spiceOwnerToken}`)
        .send({ name: 'Hijacked Category' });
      expect(crossUpdateCat.status).toBe(404);

      // Cross-tenant item creation referencing Bistro category by Spice Villa -> 404
      const crossCreateItem = await request(app)
        .post('/api/menu/items')
        .set('Authorization', `Bearer ${spiceOwnerToken}`)
        .send({
          categoryId: newCategoryId,
          name: `Cross Item ${uniqueSuffix}`,
          price: 250,
        });
      expect(crossCreateItem.status).toBe(404);

      // Create item in Bistro's new category
      const createItem = await request(app)
        .post('/api/menu/items')
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({
          categoryId: newCategoryId,
          name: `Truffle Naan ${uniqueSuffix}`,
          price: 195.5,
          isVegetarian: true,
          preparationTimeMinutes: 12,
        });
      expect(createItem.status).toBe(201);
      expect(createItem.body.data.price).toBe('195.50');
      const newItemId = createItem.body.data.id as string;
      createdItemIds.push(newItemId);

      // Negative price rejected
      const badPrice = await request(app)
        .post('/api/menu/items')
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({
          categoryId: newCategoryId,
          name: `Invalid Price ${uniqueSuffix}`,
          price: -10,
        });
      expect(badPrice.status).toBe(400);

      // Deleting non-empty category -> 409 CATEGORY_IN_USE
      const deleteNonEmpty = await request(app)
        .delete(`/api/menu/categories/${newCategoryId}`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(deleteNonEmpty.status).toBe(409);
      expect(deleteNonEmpty.body.error.code).toBe('CATEGORY_IN_USE');

      // Kitchen can toggle availability, Waiter cannot, Kitchen cannot edit price
      const kitchenPriceEdit = await request(app)
        .patch(`/api/menu/items/${newItemId}`)
        .set('Authorization', `Bearer ${bistroKitchenToken}`)
        .send({ price: 99 });
      expect(kitchenPriceEdit.status).toBe(403);

      const kitchenToggle = await request(app)
        .patch(`/api/menu/items/${newItemId}/availability`)
        .set('Authorization', `Bearer ${bistroKitchenToken}`)
        .send({ isAvailable: false });
      expect(kitchenToggle.status).toBe(200);
      expect(kitchenToggle.body.data.isAvailable).toBe(false);

      const waiterToggle = await request(app)
        .patch(`/api/menu/items/${newItemId}/availability`)
        .set('Authorization', `Bearer ${bistroWaiterToken}`)
        .send({ isAvailable: true });
      expect(waiterToggle.status).toBe(403);

      // Owner updates price & deletes item, then deletes empty category
      const ownerPriceUpdate = await request(app)
        .patch(`/api/menu/items/${newItemId}`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ price: '225.00' });
      expect(ownerPriceUpdate.status).toBe(200);
      expect(ownerPriceUpdate.body.data.price).toBe('225.00');

      const delItem = await request(app)
        .delete(`/api/menu/items/${newItemId}`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(delItem.status).toBe(200);

      const delCat = await request(app)
        .delete(`/api/menu/categories/${newCategoryId}`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(delCat.status).toBe(200);
    });

    it('blocks cross-tenant GET on single menu item', async () => {
      const bistroItems = await request(app)
        .get(`/api/menu/items?categoryId=${bistroCategoryId}`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(bistroItems.status).toBe(200);
      const bistroItemId = bistroItems.body.data[0].id as string;

      const spiceFetchBistroItem = await request(app)
        .get(`/api/menu/items/${bistroItemId}`)
        .set('Authorization', `Bearer ${spiceOwnerToken}`);
      expect(spiceFetchBistroItem.status).toBe(404);
    });
  });

  describe('Table Management & QR Token Lookup', () => {
    it('creates, updates, rotates QR token, enforces tenant isolation, and deletes a table', async () => {
      const tableNum = `T${Date.now().toString().slice(-4)}`;

      const created = await request(app)
        .post('/api/tables')
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ tableNumber: tableNum, capacity: 4 });
      expect(created.status).toBe(201);
      expect(created.body.data.qrToken).toHaveLength(48);
      const tableId = created.body.data.id as string;
      const initialQr = created.body.data.qrToken as string;
      createdTableIds.push(tableId);

      // Duplicate tableNumber in same restaurant -> 409
      const duplicate = await request(app)
        .post('/api/tables')
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ tableNumber: tableNum, capacity: 2 });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe('DUPLICATE_TABLE');

      // Staff QR lookup works for own tenant, returns 404 for another tenant
      const ownQrLookup = await request(app)
        .get(`/api/tables/qr/${initialQr}`)
        .set('Authorization', `Bearer ${bistroWaiterToken}`);
      expect(ownQrLookup.status).toBe(200);
      expect(ownQrLookup.body.data.id).toBe(tableId);

      const crossQrLookup = await request(app)
        .get(`/api/tables/qr/${spiceTableQr}`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(crossQrLookup.status).toBe(404);

      // Regenerate QR token
      const regenerated = await request(app)
        .post(`/api/tables/${tableId}/regenerate-qr`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(regenerated.status).toBe(200);
      expect(regenerated.body.data.qrToken).not.toBe(initialQr);
      expect(regenerated.body.data.qrToken).toHaveLength(48);

      // Cross-tenant delete blocked
      const crossDelete = await request(app)
        .delete(`/api/tables/${tableId}`)
        .set('Authorization', `Bearer ${spiceOwnerToken}`);
      expect(crossDelete.status).toBe(404);

      // Clean delete
      const deleted = await request(app)
        .delete(`/api/tables/${tableId}`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(deleted.status).toBe(200);
    });

    it('resolves public menu by restaurant-specific QR token from PostgreSQL', async () => {
      const bistroMenu = await request(app).get(`/api/public/qr/${bistroTableQr}`);
      expect(bistroMenu.status).toBe(200);
      expect(bistroMenu.body.data.restaurant.slug).toBe('bistro-gusto');
      expect(bistroMenu.body.data.settings.allowUpi).toBe(true);
      expect(bistroMenu.body.data.settings.upiId).toBe('bistrogusto@okaxis');
      expect(bistroMenu.body.data.categories.length).toBe(3);

      const spiceMenu = await request(app).get(`/api/public/qr/${spiceTableQr}`);
      expect(spiceMenu.status).toBe(200);
      expect(spiceMenu.body.data.restaurant.slug).toBe('spice-villa');
      expect(spiceMenu.body.data.settings.allowUpi).toBe(false);
      expect(spiceMenu.body.data.settings.upiId).toBeNull();
      expect(spiceMenu.body.data.categories.length).toBe(3);

      // Slug mismatch rejected
      const mismatchedSlug = await request(app).get(
        `/api/public/qr/${spiceTableQr}?restaurantSlug=bistro-gusto`,
      );
      expect(mismatchedSlug.status).toBe(404);
    });
  });
});
