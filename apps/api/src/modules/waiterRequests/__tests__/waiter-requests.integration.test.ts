import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  SOCKET_EVENTS,
  type SocketAckResponse,
  type WaiterRequestDto,
  type WaiterRequestRealtimeEventPayload,
  WaiterRequestStatus,
} from '@restaurant-saas/shared';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { prisma } from '../../../config/prisma.js';
import { closeSocketServer, initSocketServer } from '../../../realtime/socketServer.js';
import { signCustomerOrderToken } from '../../../utils/jwt.js';

const SEED_DEV_PASSWORD = 'DevPassword123!';

async function loginAs(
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

function waitForWaiterEvent(
  socket: ClientSocket,
  eventName: string,
  timeoutMs = 5000,
): Promise<WaiterRequestRealtimeEventPayload> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`Timed out waiting for event "${eventName}"`));
    }, timeoutMs);

    const handler = (payload: WaiterRequestRealtimeEventPayload) => {
      clearTimeout(timer);
      socket.off(eventName, handler);
      resolve(payload);
    };

    socket.on(eventName, handler);
  });
}

function expectNoWaiterEvent(socket: ClientSocket, eventName: string, waitMs = 350): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      resolve();
    }, waitMs);

    const handler = (payload: WaiterRequestRealtimeEventPayload) => {
      clearTimeout(timer);
      socket.off(eventName, handler);
      reject(
        new Error(
          `Expected no "${eventName}" event, but received one for restaurant ${payload.restaurantId}`,
        ),
      );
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

describe('Waiter Requests API, RBAC, Concurrency & Socket.IO Isolation', () => {
  let server: http.Server;
  let baseUrl: string;

  let bistroId = '';
  let spiceId = '';
  let bistroTestTableId = '';
  let bistroTestQrToken = '';
  let bistroSecondTableId = '';
  let bistroSecondQrToken = '';
  let spiceTestTableId = '';
  let spiceTestQrToken = '';
  let inactiveTableQrToken = '';

  let bistroWaiterToken = '';
  let bistroKitchenToken = '';
  let bistroAdminToken = '';
  let spiceOwnerToken = '';

  const createdRequestIds: string[] = [];
  const createdTableIds: string[] = [];

  beforeAll(async () => {
    const app = createApp({
      rateLimits: {
        loginMax: 200,
        publicOrderMax: 200,
        publicReadMax: 500,
      },
    });
    server = http.createServer(app);
    initSocketServer(server);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    const [bistroWaiter, bistroKitchen, bistroAdmin, spiceOwner] = await Promise.all([
      loginAs(baseUrl, 'bistro-gusto', 'waiter@bistrogusto.example.com'),
      loginAs(baseUrl, 'bistro-gusto', 'kitchen@bistrogusto.example.com'),
      loginAs(baseUrl, 'bistro-gusto', 'admin@bistrogusto.example.com'),
      loginAs(baseUrl, 'spice-villa', 'owner@spicevilla.example.com'),
    ]);

    bistroId = bistroWaiter.restaurantId;
    spiceId = spiceOwner.restaurantId;
    bistroWaiterToken = bistroWaiter.accessToken;
    bistroKitchenToken = bistroKitchen.accessToken;
    bistroAdminToken = bistroAdmin.accessToken;
    spiceOwnerToken = spiceOwner.accessToken;

    const suffix = crypto.randomBytes(4).toString('hex');
    bistroTestQrToken = `testbistro1_${crypto.randomBytes(16).toString('hex')}`;
    bistroSecondQrToken = `testbistro2_${crypto.randomBytes(16).toString('hex')}`;
    spiceTestQrToken = `testspice1_${crypto.randomBytes(16).toString('hex')}`;
    inactiveTableQrToken = `testinactive_${crypto.randomBytes(16).toString('hex')}`;

    const [tB1, tB2, tBInactive, tS1] = await Promise.all([
      prisma.table.create({
        data: {
          restaurantId: bistroId,
          tableNumber: `W1-${suffix}`,
          qrToken: bistroTestQrToken,
          capacity: 4,
          isActive: true,
        },
      }),
      prisma.table.create({
        data: {
          restaurantId: bistroId,
          tableNumber: `W2-${suffix}`,
          qrToken: bistroSecondQrToken,
          capacity: 2,
          isActive: true,
        },
      }),
      prisma.table.create({
        data: {
          restaurantId: bistroId,
          tableNumber: `WI-${suffix}`,
          qrToken: inactiveTableQrToken,
          capacity: 2,
          isActive: false,
        },
      }),
      prisma.table.create({
        data: {
          restaurantId: spiceId,
          tableNumber: `WS1-${suffix}`,
          qrToken: spiceTestQrToken,
          capacity: 4,
          isActive: true,
        },
      }),
    ]);

    bistroTestTableId = tB1.id;
    bistroSecondTableId = tB2.id;
    spiceTestTableId = tS1.id;
    createdTableIds.push(tB1.id, tB2.id, tBInactive.id, tS1.id);
  });

  afterAll(async () => {
    if (createdRequestIds.length > 0) {
      await prisma.waiterRequest.deleteMany({
        where: { id: { in: createdRequestIds } },
      });
    }
    if (createdTableIds.length > 0) {
      await prisma.waiterRequest.deleteMany({
        where: { tableId: { in: createdTableIds } },
      });
      await prisma.table.deleteMany({
        where: { id: { in: createdTableIds } },
      });
    }
    await closeSocketServer();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('rejects invalid and inactive QR tokens when creating a waiter request', async () => {
    const unknownTokenRes = await request(baseUrl)
      .post('/api/public/qr/unknown_qr_token_00000000000000/waiter-requests')
      .send({});
    expect(unknownTokenRes.status).toBe(404);
    expect(unknownTokenRes.body.error.code).toBe('QR_TOKEN_NOT_FOUND');

    const malformedRes = await request(baseUrl)
      .post('/api/public/qr/short/waiter-requests')
      .send({});
    expect(malformedRes.status).toBe(400);

    const inactiveRes = await request(baseUrl)
      .post(`/api/public/qr/${inactiveTableQrToken}/waiter-requests`)
      .send({});
    expect(inactiveRes.status).toBe(404);
    expect(inactiveRes.body.error.code).toBe('QR_TOKEN_NOT_FOUND');
  });

  it('rejects untrusted restaurantId/tableId overrides in public request body', async () => {
    const forgedBodyRes = await request(baseUrl)
      .post(`/api/public/qr/${bistroTestQrToken}/waiter-requests`)
      .send({
        restaurantId: spiceId,
        tableId: spiceTestTableId,
      });

    expect(forgedBodyRes.status).toBe(400);
    expect(forgedBodyRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('creates waiter request, prevents sequential & concurrent duplicates, and allows a new request after RESOLVED', async () => {
    // Send 5 concurrent creation calls for the same table
    const concurrentResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(baseUrl).post(`/api/public/qr/${bistroTestQrToken}/waiter-requests`).send({}),
      ),
    );

    const createdResponses = concurrentResults.filter((r) => r.status === 201);
    const conflictResponses = concurrentResults.filter((r) => r.status === 409);

    expect(createdResponses.length).toBe(1);
    expect(conflictResponses.length).toBe(4);

    const firstCreatedResponse = createdResponses[0];
    if (!firstCreatedResponse) {
      throw new Error('Expected one created waiter request response');
    }
    const created = firstCreatedResponse.body.data as WaiterRequestDto;
    createdRequestIds.push(created.id);
    expect(created.restaurantId).toBe(bistroId);
    expect(created.tableId).toBe(bistroTestTableId);
    expect(created.status).toBe(WaiterRequestStatus.PENDING);

    // Public menu endpoint also surfaces the active waiter request for this table
    const menuRes = await request(baseUrl).get(`/api/public/qr/${bistroTestQrToken}`);
    expect(menuRes.status).toBe(200);
    expect(menuRes.body.data.activeWaiterRequest?.id).toBe(created.id);

    // Customers or unauthenticated callers cannot acknowledge or resolve
    const unauthAck = await request(baseUrl).patch(
      `/api/waiter-requests/${created.id}/acknowledge`,
    );
    expect(unauthAck.status).toBe(401);

    const customerOrderToken = signCustomerOrderToken({
      orderId: crypto.randomUUID(),
      restaurantId: bistroId,
      tableId: bistroTestTableId,
    });
    const customerAck = await request(baseUrl)
      .patch(`/api/waiter-requests/${created.id}/acknowledge`)
      .set('Authorization', `Bearer ${customerOrderToken}`);
    expect(customerAck.status).toBe(401);

    // Cross-restaurant staff cannot access or modify Bistro Gusto waiter requests
    const spiceList = await request(baseUrl)
      .get('/api/waiter-requests')
      .set('Authorization', `Bearer ${spiceOwnerToken}`);
    expect(spiceList.status).toBe(200);
    expect((spiceList.body.data as WaiterRequestDto[]).some((r) => r.id === created.id)).toBe(
      false,
    );

    const crossTenantAck = await request(baseUrl)
      .patch(`/api/waiter-requests/${created.id}/acknowledge`)
      .set('Authorization', `Bearer ${spiceOwnerToken}`);
    expect(crossTenantAck.status).toBe(404);

    const crossTenantResolve = await request(baseUrl)
      .patch(`/api/waiter-requests/${created.id}/resolve`)
      .set('Authorization', `Bearer ${spiceOwnerToken}`);
    expect(crossTenantResolve.status).toBe(404);

    // Authorized Bistro Waiter acknowledges
    const ackRes = await request(baseUrl)
      .patch(`/api/waiter-requests/${created.id}/acknowledge`)
      .set('Authorization', `Bearer ${bistroWaiterToken}`);
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.status).toBe(WaiterRequestStatus.ACKNOWLEDGED);
    expect(ackRes.body.data.acknowledgedByStaff?.name).toBe('Karan Singh');

    // Duplicate active request while ACKNOWLEDGED is still blocked
    const dupWhileAck = await request(baseUrl)
      .post(`/api/public/qr/${bistroTestQrToken}/waiter-requests`)
      .send({});
    expect(dupWhileAck.status).toBe(409);
    expect(dupWhileAck.body.error.code).toBe('WAITER_REQUEST_ALREADY_ACTIVE');

    // Double acknowledge is rejected
    const doubleAck = await request(baseUrl)
      .patch(`/api/waiter-requests/${created.id}/acknowledge`)
      .set('Authorization', `Bearer ${bistroAdminToken}`);
    expect(doubleAck.status).toBe(409);

    // Bistro Kitchen staff resolves the request
    const resolveRes = await request(baseUrl)
      .patch(`/api/waiter-requests/${created.id}/resolve`)
      .set('Authorization', `Bearer ${bistroKitchenToken}`);
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.status).toBe(WaiterRequestStatus.RESOLVED);
    expect(resolveRes.body.data.resolvedByStaff?.name).toBe('Rohan Verma');

    // Double resolve is rejected
    const doubleResolve = await request(baseUrl)
      .patch(`/api/waiter-requests/${created.id}/resolve`)
      .set('Authorization', `Bearer ${bistroAdminToken}`);
    expect(doubleResolve.status).toBe(409);

    // Once RESOLVED, customer can create a brand-new request for the same table
    const secondCallRes = await request(baseUrl)
      .post(`/api/public/qr/${bistroTestQrToken}/waiter-requests`)
      .send({});
    expect(secondCallRes.status).toBe(201);
    const secondCreated = secondCallRes.body.data as WaiterRequestDto;
    createdRequestIds.push(secondCreated.id);
    expect(secondCreated.id).not.toBe(created.id);
    expect(secondCreated.status).toBe(WaiterRequestStatus.PENDING);

    // Clean up second request to RESOLVED for downstream socket test
    const cleanupResolve = await request(baseUrl)
      .patch(`/api/waiter-requests/${secondCreated.id}/resolve`)
      .set('Authorization', `Bearer ${bistroAdminToken}`);
    expect(cleanupResolve.status).toBe(200);
  });

  it('isolates Socket.IO waiter request events by restaurant and customer table', async () => {
    const [bistroStaffSock, spiceStaffSock, table1CustomerSock, table2CustomerSock] =
      await Promise.all([
        connectSocket(baseUrl, { token: bistroAdminToken }),
        connectSocket(baseUrl, { token: spiceOwnerToken }),
        connectSocket(baseUrl, { qrToken: bistroTestQrToken }),
        connectSocket(baseUrl, { qrToken: bistroSecondQrToken }),
      ]);

    try {
      const bistroStaffRequested = waitForWaiterEvent(
        bistroStaffSock,
        SOCKET_EVENTS.WAITER_REQUESTED,
      );
      const spiceStaffNoEvent = expectNoWaiterEvent(spiceStaffSock, SOCKET_EVENTS.WAITER_REQUESTED);
      const table2NoEvent = expectNoWaiterEvent(table2CustomerSock, SOCKET_EVENTS.WAITER_REQUESTED);
      const table1Requested = waitForWaiterEvent(
        table1CustomerSock,
        SOCKET_EVENTS.WAITER_REQUESTED,
      );

      const createRes = await request(baseUrl)
        .post(`/api/public/qr/${bistroTestQrToken}/waiter-requests`)
        .send({});
      expect(createRes.status).toBe(201);
      const reqDto = createRes.body.data as WaiterRequestDto;
      createdRequestIds.push(reqDto.id);

      const [staffPayload, table1Payload] = await Promise.all([
        bistroStaffRequested,
        table1Requested,
        spiceStaffNoEvent,
        table2NoEvent,
      ]);
      expect(staffPayload.waiterRequest.id).toBe(reqDto.id);
      expect(table1Payload.waiterRequest.tableId).toBe(bistroTestTableId);

      // Acknowledge notifies Bistro staff & Table 1 customer, NOT Spice Villa or Table 2
      const bistroStaffAck = waitForWaiterEvent(bistroStaffSock, SOCKET_EVENTS.WAITER_ACKNOWLEDGED);
      const table1Ack = waitForWaiterEvent(table1CustomerSock, SOCKET_EVENTS.WAITER_ACKNOWLEDGED);
      const spiceNoAck = expectNoWaiterEvent(spiceStaffSock, SOCKET_EVENTS.WAITER_ACKNOWLEDGED);
      const table2NoAck = expectNoWaiterEvent(
        table2CustomerSock,
        SOCKET_EVENTS.WAITER_ACKNOWLEDGED,
      );

      await request(baseUrl)
        .patch(`/api/waiter-requests/${reqDto.id}/acknowledge`)
        .set('Authorization', `Bearer ${bistroWaiterToken}`)
        .expect(200);

      await Promise.all([bistroStaffAck, table1Ack, spiceNoAck, table2NoAck]);

      // Resolve notifies Bistro staff & Table 1 customer
      const bistroStaffResolved = waitForWaiterEvent(
        bistroStaffSock,
        SOCKET_EVENTS.WAITER_RESOLVED,
      );
      const table1Resolved = waitForWaiterEvent(table1CustomerSock, SOCKET_EVENTS.WAITER_RESOLVED);

      await request(baseUrl)
        .patch(`/api/waiter-requests/${reqDto.id}/resolve`)
        .set('Authorization', `Bearer ${bistroKitchenToken}`)
        .expect(200);

      const [resolvedStaff, resolvedCustomer] = await Promise.all([
        bistroStaffResolved,
        table1Resolved,
      ]);
      expect(resolvedStaff.waiterRequest.status).toBe(WaiterRequestStatus.RESOLVED);
      expect(resolvedCustomer.waiterRequest.status).toBe(WaiterRequestStatus.RESOLVED);

      // SYNC_WAITER_REQUESTS respects tenant boundaries
      const spiceSync = await emitWithAck<{
        waiterRequests: WaiterRequestDto[];
        syncedAt: string;
      }>(spiceStaffSock, SOCKET_EVENTS.SYNC_WAITER_REQUESTS, {});
      expect(spiceSync.ok).toBe(true);
      if (spiceSync.ok) {
        expect(spiceSync.data.waiterRequests.every((r) => r.restaurantId === spiceId)).toBe(true);
        expect(spiceSync.data.waiterRequests.some((r) => r.id === reqDto.id)).toBe(false);
      }

      // Customer SYNC_WAITER_REQUESTS only returns that table's request
      const table2Sync = await emitWithAck<{
        waiterRequests: WaiterRequestDto[];
        syncedAt: string;
      }>(table2CustomerSock, SOCKET_EVENTS.SYNC_WAITER_REQUESTS, {
        requestId: reqDto.id,
      });
      expect(table2Sync.ok).toBe(true);
      if (table2Sync.ok) {
        expect(table2Sync.data.waiterRequests).toHaveLength(0);
      }
      expect(bistroSecondTableId).not.toBe(bistroTestTableId);
    } finally {
      bistroStaffSock.close();
      spiceStaffSock.close();
      table1CustomerSock.close();
      table2CustomerSock.close();
    }
  });
});
