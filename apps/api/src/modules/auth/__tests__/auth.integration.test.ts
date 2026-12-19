import { StaffRole } from '@restaurant-saas/shared';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { prisma } from '../../../config/prisma.js';
import { errorHandler } from '../../../middleware/errorHandler.js';
import {
  authenticateStaff,
  getAuthContext,
  requireRestaurantScope,
  requireRoles,
} from '../../../middleware/auth.js';
import { hashPassword } from '../../../utils/password.js';

const SEED_DEV_PASSWORD = 'DevPassword123!';

describe('Milestone 2.1 — Staff Authentication, RBAC & Tenant Scope', () => {
  const app = createApp();

  let bistroId = '';
  let spiceId = '';
  let bistroOwnerToken = '';
  let bistroAdminToken = '';
  let bistroKitchenToken = '';
  let bistroWaiterToken = '';
  let spiceOwnerToken = '';

  const tempIds: { staffIds: string[]; restaurantIds: string[] } = {
    staffIds: [],
    restaurantIds: [],
  };

  beforeAll(async () => {
    const bistro = await prisma.restaurant.findUniqueOrThrow({
      where: { slug: 'bistro-gusto' },
    });
    const spice = await prisma.restaurant.findUniqueOrThrow({
      where: { slug: 'spice-villa' },
    });
    bistroId = bistro.id;
    spiceId = spice.id;
  });

  afterAll(async () => {
    if (tempIds.staffIds.length > 0) {
      await prisma.staff.deleteMany({
        where: { id: { in: tempIds.staffIds } },
      });
    }
    if (tempIds.restaurantIds.length > 0) {
      await prisma.restaurant.deleteMany({
        where: { id: { in: tempIds.restaurantIds } },
      });
    }
    await prisma.$disconnect();
  });

  describe('POST /api/auth/login', () => {
    it('logs in Bistro Gusto OWNER, ADMIN, KITCHEN, and WAITER without leaking passwordHash', async () => {
      const credentials = [
        { email: 'owner@bistrogusto.example.com', role: StaffRole.OWNER },
        { email: 'admin@bistrogusto.example.com', role: StaffRole.ADMIN },
        { email: 'kitchen@bistrogusto.example.com', role: StaffRole.KITCHEN },
        { email: 'waiter@bistrogusto.example.com', role: StaffRole.WAITER },
      ] as const;

      const tokens: Record<string, string> = {};

      for (const cred of credentials) {
        const res = await request(app).post('/api/auth/login').send({
          restaurantSlug: 'bistro-gusto',
          email: cred.email,
          password: SEED_DEV_PASSWORD,
        });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(typeof res.body.data.accessToken).toBe('string');
        expect(res.body.data.staff.email).toBe(cred.email);
        expect(res.body.data.staff.role).toBe(cred.role);
        expect(res.body.data.staff.restaurantId).toBe(bistroId);
        expect(res.body.data.staff.passwordHash).toBeUndefined();
        expect(res.body.data.restaurant.slug).toBe('bistro-gusto');

        tokens[cred.role] = res.body.data.accessToken as string;
      }

      bistroOwnerToken = tokens[StaffRole.OWNER] ?? '';
      bistroAdminToken = tokens[StaffRole.ADMIN] ?? '';
      bistroKitchenToken = tokens[StaffRole.KITCHEN] ?? '';
      bistroWaiterToken = tokens[StaffRole.WAITER] ?? '';
    });

    it('logs in Spice Villa OWNER and isolates tenant context', async () => {
      const res = await request(app).post('/api/auth/login').send({
        restaurantSlug: 'spice-villa',
        email: 'owner@spicevilla.example.com',
        password: SEED_DEV_PASSWORD,
      });

      expect(res.status).toBe(200);
      expect(res.body.data.staff.restaurantId).toBe(spiceId);
      expect(res.body.data.restaurant.slug).toBe('spice-villa');
      spiceOwnerToken = res.body.data.accessToken as string;
    });

    it('supports login when restaurantSlug is omitted and email is unique across tenants', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'OWNER@BISTROGUSTO.EXAMPLE.COM',
        password: SEED_DEV_PASSWORD,
      });

      expect(res.status).toBe(200);
      expect(res.body.data.restaurant.slug).toBe('bistro-gusto');
    });

    it('rejects cross-restaurant slug + email mismatch with 401', async () => {
      const res = await request(app).post('/api/auth/login').send({
        restaurantSlug: 'bistro-gusto',
        email: 'owner@spicevilla.example.com',
        password: SEED_DEV_PASSWORD,
      });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('rejects wrong password and unknown user with 401', async () => {
      const badPassword = await request(app).post('/api/auth/login').send({
        restaurantSlug: 'bistro-gusto',
        email: 'owner@bistrogusto.example.com',
        password: 'WrongPassword!',
      });
      expect(badPassword.status).toBe(401);
      expect(badPassword.body.error.code).toBe('INVALID_CREDENTIALS');

      const unknownEmail = await request(app).post('/api/auth/login').send({
        restaurantSlug: 'bistro-gusto',
        email: 'nobody@bistrogusto.example.com',
        password: SEED_DEV_PASSWORD,
      });
      expect(unknownEmail.status).toBe(401);
    });

    it('validates login request body via Zod', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'not-an-email',
        password: '',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('requires restaurantSlug when the same email exists in multiple restaurants', async () => {
      const sharedEmail = `shared.manager.${Date.now()}@example.com`;
      const passwordHash = await hashPassword(SEED_DEV_PASSWORD);

      const staffA = await prisma.staff.create({
        data: {
          restaurantId: bistroId,
          name: 'Shared Test A',
          email: sharedEmail,
          passwordHash,
          role: StaffRole.ADMIN,
        },
      });
      const staffB = await prisma.staff.create({
        data: {
          restaurantId: spiceId,
          name: 'Shared Test B',
          email: sharedEmail,
          passwordHash,
          role: StaffRole.ADMIN,
        },
      });
      tempIds.staffIds.push(staffA.id, staffB.id);

      const ambiguousRes = await request(app).post('/api/auth/login').send({
        email: sharedEmail,
        password: SEED_DEV_PASSWORD,
      });
      expect(ambiguousRes.status).toBe(400);
      expect(ambiguousRes.body.error.code).toBe('RESTAURANT_SLUG_REQUIRED');

      const scopedRes = await request(app).post('/api/auth/login').send({
        restaurantSlug: 'spice-villa',
        email: sharedEmail,
        password: SEED_DEV_PASSWORD,
      });
      expect(scopedRes.status).toBe(200);
      expect(scopedRes.body.data.staff.id).toBe(staffB.id);
      expect(scopedRes.body.data.staff.restaurantId).toBe(spiceId);
    });

    it('blocks inactive staff accounts and inactive restaurants', async () => {
      const passwordHash = await hashPassword(SEED_DEV_PASSWORD);

      const disabledStaff = await prisma.staff.create({
        data: {
          restaurantId: bistroId,
          name: 'Disabled Staff',
          email: `disabled.${Date.now()}@bistrogusto.example.com`,
          passwordHash,
          role: StaffRole.WAITER,
          isActive: false,
        },
      });
      tempIds.staffIds.push(disabledStaff.id);

      const disabledRes = await request(app).post('/api/auth/login').send({
        restaurantSlug: 'bistro-gusto',
        email: disabledStaff.email,
        password: SEED_DEV_PASSWORD,
      });
      expect(disabledRes.status).toBe(403);
      expect(disabledRes.body.error.code).toBe('ACCOUNT_DISABLED');

      const inactiveRest = await prisma.restaurant.create({
        data: {
          name: 'Closed Cafe',
          slug: `closed-cafe-${Date.now()}`,
          isActive: false,
          staff: {
            create: {
              name: 'Closed Owner',
              email: `owner.${Date.now()}@closed.example.com`,
              passwordHash,
              role: StaffRole.OWNER,
            },
          },
        },
        include: { staff: true },
      });
      tempIds.restaurantIds.push(inactiveRest.id);

      const inactiveRestRes = await request(app).post('/api/auth/login').send({
        restaurantSlug: inactiveRest.slug,
        email: inactiveRest.staff[0]!.email,
        password: SEED_DEV_PASSWORD,
      });
      expect(inactiveRestRes.status).toBe(403);
      expect(inactiveRestRes.body.error.code).toBe('RESTAURANT_INACTIVE');
    });
  });

  describe('GET /api/auth/me', () => {
    it('rejects missing, malformed, and invalid tokens with 401', async () => {
      const missing = await request(app).get('/api/auth/me');
      expect(missing.status).toBe(401);

      const malformed = await request(app).get('/api/auth/me').set('Authorization', 'Basic abc123');
      expect(malformed.status).toBe(401);
      expect(malformed.body.error.code).toBe('INVALID_AUTH_HEADER');

      const tampered = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalid.jwt.token');
      expect(tampered.status).toBe(401);
      expect(tampered.body.error.code).toBe('INVALID_TOKEN');
    });

    it('returns authenticated staff profile without passwordHash', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${bistroOwnerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.staff.email).toBe('owner@bistrogusto.example.com');
      expect(res.body.data.staff.passwordHash).toBeUndefined();
      expect(res.body.data.restaurant.id).toBe(bistroId);
    });

    it('immediately blocks tokens of deactivated staff accounts', async () => {
      const passwordHash = await hashPassword(SEED_DEV_PASSWORD);
      const email = `revoked.${Date.now()}@bistrogusto.example.com`;

      const staff = await prisma.staff.create({
        data: {
          restaurantId: bistroId,
          name: 'To Deactivate',
          email,
          passwordHash,
          role: StaffRole.WAITER,
          isActive: true,
        },
      });
      tempIds.staffIds.push(staff.id);

      const loginRes = await request(app).post('/api/auth/login').send({
        restaurantSlug: 'bistro-gusto',
        email,
        password: SEED_DEV_PASSWORD,
      });
      expect(loginRes.status).toBe(200);
      const token = loginRes.body.data.accessToken as string;

      await prisma.staff.update({
        where: { id: staff.id },
        data: { isActive: false },
      });

      const meRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
      expect(meRes.status).toBe(403);
      expect(meRes.body.error.code).toBe('ACCOUNT_DISABLED');
    });
  });

  describe('Role-based & Restaurant-scoped Middleware', () => {
    const testApp = express();
    testApp.use(express.json());

    testApp.get(
      '/restaurants/:restaurantId/owner-only',
      authenticateStaff,
      requireRestaurantScope({ param: 'restaurantId' }),
      requireRoles(StaffRole.OWNER),
      (req, res) => {
        res.json({ success: true, auth: getAuthContext(req) });
      },
    );

    testApp.get(
      '/restaurants/:restaurantId/kitchen-board',
      authenticateStaff,
      requireRestaurantScope({ param: 'restaurantId' }),
      requireRoles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.KITCHEN),
      (req, res) => {
        res.json({ success: true, role: getAuthContext(req).role });
      },
    );

    testApp.post(
      '/tenant-body-check',
      authenticateStaff,
      requireRestaurantScope({ bodyField: 'restaurantId' }),
      (_req, res) => {
        res.json({ success: true });
      },
    );

    testApp.use(errorHandler);

    it('enforces role permissions for OWNER, ADMIN, KITCHEN, and WAITER', async () => {
      const ownerOk = await request(testApp)
        .get(`/restaurants/${bistroId}/owner-only`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(ownerOk.status).toBe(200);

      const adminDeniedOwner = await request(testApp)
        .get(`/restaurants/${bistroId}/owner-only`)
        .set('Authorization', `Bearer ${bistroAdminToken}`);
      expect(adminDeniedOwner.status).toBe(403);
      expect(adminDeniedOwner.body.error.code).toBe('FORBIDDEN');

      const kitchenAllowed = await request(testApp)
        .get(`/restaurants/${bistroId}/kitchen-board`)
        .set('Authorization', `Bearer ${bistroKitchenToken}`);
      expect(kitchenAllowed.status).toBe(200);

      const waiterDeniedKitchen = await request(testApp)
        .get(`/restaurants/${bistroId}/kitchen-board`)
        .set('Authorization', `Bearer ${bistroWaiterToken}`);
      expect(waiterDeniedKitchen.status).toBe(403);
      expect(waiterDeniedKitchen.body.error.code).toBe('FORBIDDEN');
    });

    it('blocks cross-restaurant access even for OWNER role', async () => {
      const bistroReadingSpice = await request(testApp)
        .get(`/restaurants/${spiceId}/owner-only`)
        .set('Authorization', `Bearer ${bistroOwnerToken}`);
      expect(bistroReadingSpice.status).toBe(403);
      expect(bistroReadingSpice.body.error.code).toBe('TENANT_ACCESS_DENIED');

      const spiceReadingBistro = await request(testApp)
        .get(`/restaurants/${bistroId}/owner-only`)
        .set('Authorization', `Bearer ${spiceOwnerToken}`);
      expect(spiceReadingBistro.status).toBe(403);
      expect(spiceReadingBistro.body.error.code).toBe('TENANT_ACCESS_DENIED');

      const crossBodyAttempt = await request(testApp)
        .post('/tenant-body-check')
        .set('Authorization', `Bearer ${bistroOwnerToken}`)
        .send({ restaurantId: spiceId });
      expect(crossBodyAttempt.status).toBe(403);
      expect(crossBodyAttempt.body.error.code).toBe('TENANT_ACCESS_DENIED');
    });
  });
});
