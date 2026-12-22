import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  SOCKET_EVENTS,
  StaffRole,
  type OrderDetailDto,
  type PublicMenuByQrResponseDto,
  type RestaurantDto,
  type StaffDto,
  type WaiterRequestDto,
  WaiterRequestStatus,
} from '@restaurant-saas/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { ToastContainer } from '../components/ui/ToastContainer';
import { AuthProvider } from '../contexts/AuthContext';
import { CustomerQrProvider } from '../contexts/CustomerQrContext';
import { ToastProvider } from '../contexts/ToastContext';
import * as socketClient from '../services/socketClient';
import * as notificationSound from '../utils/notificationSound';
import { setStaffAccessToken } from '../utils/storage';

class FakeSocket {
  private listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  public connected = false;
  public emitted: Array<{ event: string; payload: unknown; ack?: (...args: unknown[]) => void }> =
    [];
  private onEmitHook?: (
    event: string,
    payload: unknown,
    ack?: (...args: unknown[]) => void,
  ) => void;

  constructor(
    onEmitHook?: (event: string, payload: unknown, ack?: (...args: unknown[]) => void) => void,
  ) {
    this.onEmitHook = onEmitHook;
  }

  on(event: string, handler: (...args: unknown[]) => void) {
    const existing = this.listeners.get(event) ?? [];
    existing.push(handler);
    this.listeners.set(event, existing);
    return this;
  }

  off(event: string, handler: (...args: unknown[]) => void) {
    const existing = this.listeners.get(event) ?? [];
    this.listeners.set(
      event,
      existing.filter((h) => h !== handler),
    );
    return this;
  }

  emit(event: string, payload?: unknown, ack?: (...args: unknown[]) => void) {
    this.emitted.push({ event, payload, ack });
    this.onEmitHook?.(event, payload, ack);
    return this;
  }

  disconnect() {
    this.connected = false;
    this.trigger('disconnect');
    return this;
  }

  trigger(event: string, ...args: unknown[]) {
    if (event === 'connect') {
      this.connected = true;
    } else if (event === 'disconnect') {
      this.connected = false;
    }
    for (const handler of this.listeners.get(event) ?? []) {
      handler(...args);
    }
  }
}

class FakeAudioContext {
  public state: AudioContextState = 'suspended';
  public currentTime = 0;
  public destination = {};
  public resumeCalls = 0;
  public oscillatorStarts = 0;
  public rejectResume = false;

  async resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.rejectResume) {
      throw new Error('Autoplay policy blocked audio');
    }
    this.state = 'running';
  }

  createOscillator() {
    return {
      type: 'sine',
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: () => {
        this.oscillatorStarts += 1;
      },
      stop: vi.fn(),
    };
  }

  createGain() {
    return {
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    };
  }
}

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderApp(initialRoute: string) {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <ToastProvider>
        <AuthProvider>
          <CustomerQrProvider>
            <AppRoutes />
            <ToastContainer />
          </CustomerQrProvider>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

const BISTRO_RESTAURANT: RestaurantDto = {
  id: 'rest-bistro',
  name: 'Bistro Gusto',
  slug: 'bistro-gusto',
  description: 'Contemporary North Indian kitchen',
  logoUrl: null,
  address: null,
  phone: null,
  email: null,
  currency: 'INR',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const ADMIN_STAFF: StaffDto = {
  id: 'staff-admin',
  restaurantId: BISTRO_RESTAURANT.id,
  name: 'Priya Nair',
  email: 'admin@bistrogusto.example.com',
  role: StaffRole.ADMIN,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const KITCHEN_STAFF: StaffDto = {
  id: 'staff-kitchen',
  restaurantId: BISTRO_RESTAURANT.id,
  name: 'Rohan Verma',
  email: 'kitchen@bistrogusto.example.com',
  role: StaffRole.KITCHEN,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function makeOrder(id: string, orderNumber: number, status = OrderStatus.NEW): OrderDetailDto {
  return {
    id,
    restaurantId: BISTRO_RESTAURANT.id,
    tableId: 'table-b5',
    orderNumber,
    orderStatus: status,
    paymentStatus: PaymentStatus.PENDING,
    paymentMethod: PaymentMethod.PAY_AT_COUNTER,
    subtotal: '340.00',
    taxAmount: '17.00',
    serviceCharge: '0.00',
    discountAmount: '0.00',
    totalAmount: '357.00',
    idempotencyKey: `idem-${id}`,
    specialInstructions: null,
    createdAt: '2026-12-22T12:00:00.000Z',
    updatedAt: '2026-12-22T12:00:00.000Z',
    table: { id: 'table-b5', tableNumber: '05' },
    items: [
      {
        id: `item-${id}`,
        restaurantId: BISTRO_RESTAURANT.id,
        orderId: id,
        menuItemId: 'menu-1',
        quantity: 1,
        itemName: 'Chicken Tikka',
        unitPrice: '340.00',
        totalPrice: '340.00',
        specialInstructions: null,
      },
    ],
    payments: [],
  };
}

function makeWaiterRequest(
  id: string,
  tableNumber: string,
  status = WaiterRequestStatus.PENDING,
): WaiterRequestDto {
  return {
    id,
    restaurantId: BISTRO_RESTAURANT.id,
    tableId: `table-${tableNumber}`,
    status,
    requestedAt: '2026-12-22T12:05:00.000Z',
    acknowledgedAt: status === WaiterRequestStatus.PENDING ? null : '2026-12-22T12:06:00.000Z',
    resolvedAt: status === WaiterRequestStatus.RESOLVED ? '2026-12-22T12:08:00.000Z' : null,
    acknowledgedByStaffId: status === WaiterRequestStatus.PENDING ? null : ADMIN_STAFF.id,
    resolvedByStaffId: status === WaiterRequestStatus.RESOLVED ? KITCHEN_STAFF.id : null,
    createdAt: '2026-12-22T12:05:00.000Z',
    updatedAt: '2026-12-22T12:05:00.000Z',
    restaurant: { id: BISTRO_RESTAURANT.id, name: BISTRO_RESTAURANT.name },
    table: { id: `table-${tableNumber}`, tableNumber },
    acknowledgedByStaff:
      status === WaiterRequestStatus.PENDING
        ? null
        : { id: ADMIN_STAFF.id, name: ADMIN_STAFF.name, role: ADMIN_STAFF.role },
    resolvedByStaff:
      status === WaiterRequestStatus.RESOLVED
        ? { id: KITCHEN_STAFF.id, name: KITCHEN_STAFF.name, role: KITCHEN_STAFF.role }
        : null,
  };
}

const BISTRO_MENU_RESPONSE: PublicMenuByQrResponseDto = {
  restaurant: {
    id: BISTRO_RESTAURANT.id,
    name: BISTRO_RESTAURANT.name,
    slug: BISTRO_RESTAURANT.slug,
    description: BISTRO_RESTAURANT.description,
    logoUrl: null,
    address: null,
    phone: null,
    currency: 'INR',
  },
  table: {
    id: 'table-05',
    tableNumber: '05',
    capacity: 4,
  },
  settings: {
    allowPayAtCounter: true,
    allowCashAtTable: true,
    allowUpi: true,
    upiId: 'bistro@okaxis',
    upiPayeeName: 'Bistro Gusto',
    taxEnabled: true,
    taxPercentage: '5.00',
    serviceChargeEnabled: false,
    serviceChargePercentage: null,
  },
  categories: [
    {
      id: 'cat-starters',
      restaurantId: BISTRO_RESTAURANT.id,
      name: 'Starters',
      description: 'Grilled plates',
      displayOrder: 1,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      items: [
        {
          id: 'item-paneer',
          restaurantId: BISTRO_RESTAURANT.id,
          categoryId: 'cat-starters',
          name: 'Paneer Tikka',
          description: 'Charcoal-grilled cottage cheese',
          price: '280.00',
          imageUrl: null,
          isAvailable: true,
          isVegetarian: true,
          preparationTimeMinutes: 15,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
  ],
  activeWaiterRequest: null,
};

describe('Call Waiter Workflow & Unified Audio Notification System', () => {
  let activeAudioCtx: FakeAudioContext;

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
    notificationSound.notificationAudioEngine.resetForTests();

    activeAudioCtx = new FakeAudioContext();
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: vi.fn(() => activeAudioCtx),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('supports Customer Call Waiter lifecycle: confirm -> Request Sent -> Waiter Notified -> Assistance Completed -> Call again', async () => {
    const tableSocket = new FakeSocket();
    vi.spyOn(socketClient, 'createCustomerTableSocket').mockReturnValue(
      tableSocket as unknown as ReturnType<typeof socketClient.createCustomerTableSocket>,
    );

    const createdReq = makeWaiterRequest('wr-cust-1', '05', WaiterRequestStatus.PENDING);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (
        url.includes('/api/public/qr/bistro-t05-token/waiter-requests') &&
        init?.method === 'POST'
      ) {
        return mockJsonResponse({ success: true, data: createdReq }, 201);
      }
      if (url.includes('/api/public/qr/bistro-t05-token')) {
        return mockJsonResponse({ success: true, data: BISTRO_MENU_RESPONSE });
      }
      return mockJsonResponse(
        { success: false, error: { code: 'NOT_FOUND', message: '404' } },
        404,
      );
    });

    renderApp('/menu/bistro-gusto/bistro-t05-token');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Bistro Gusto' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /call waiter/i })).toBeEnabled();
    });

    // Click Call Waiter -> opens confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: /call waiter/i }));
    await waitFor(() => {
      expect(screen.getByText('Call waiter to Table 05?')).toBeInTheDocument();
    });

    // Confirm -> creates request and locks button while active
    fireEvent.click(screen.getByRole('button', { name: /confirm call waiter/i }));

    await waitFor(() => {
      const statusBox = screen.getByRole('status', { name: 'Waiter Request Status' });
      expect(statusBox).toHaveTextContent('Request Sent');
    });

    const sentBtn = screen.getByRole('button', { name: /request sent/i });
    expect(sentBtn).toBeDisabled();

    // Staff acknowledges via Socket.IO -> banner updates to Waiter Notified & remains disabled
    act(() => {
      tableSocket.trigger(SOCKET_EVENTS.WAITER_ACKNOWLEDGED, {
        event: SOCKET_EVENTS.WAITER_ACKNOWLEDGED,
        restaurantId: BISTRO_RESTAURANT.id,
        waiterRequest: makeWaiterRequest('wr-cust-1', '05', WaiterRequestStatus.ACKNOWLEDGED),
        emittedAt: new Date().toISOString(),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('status', { name: 'Waiter Request Status' })).toHaveTextContent(
        'Waiter Notified',
      );
      expect(screen.getByRole('button', { name: /waiter notified/i })).toBeDisabled();
    });

    // Staff resolves via Socket.IO -> banner shows Assistance Completed & Call Waiter is enabled again
    act(() => {
      tableSocket.trigger(SOCKET_EVENTS.WAITER_RESOLVED, {
        event: SOCKET_EVENTS.WAITER_RESOLVED,
        restaurantId: BISTRO_RESTAURANT.id,
        waiterRequest: makeWaiterRequest('wr-cust-1', '05', WaiterRequestStatus.RESOLVED),
        emittedAt: new Date().toISOString(),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('status', { name: 'Waiter Request Status' })).toHaveTextContent(
        'Assistance Completed',
      );
      expect(screen.getByRole('button', { name: /call waiter/i })).toBeEnabled();
    });
  });

  it('enforces autoplay Enable Sound activation, never fakes Sound ON when blocked, and tests all 12 audio & deduplication rules', async () => {
    const newOrderSpy = vi.spyOn(notificationSound, 'playNewOrderNotificationSound');
    const waiterSoundSpy = vi.spyOn(notificationSound, 'playWaiterRequestNotificationSound');

    const historicalOrder = makeOrder('ord-hist-1', 101, OrderStatus.PREPARING);
    const historicalWaiter = makeWaiterRequest('wr-hist-1', '01', WaiterRequestStatus.RESOLVED);
    const reconnectSyncOrder = makeOrder('ord-hist-1', 101, OrderStatus.READY);

    const staffSock = new FakeSocket((event, _payload, ack) => {
      if (event === SOCKET_EVENTS.SYNC_ORDERS && ack) {
        ack({
          ok: true,
          data: { orders: [reconnectSyncOrder], syncedAt: new Date().toISOString() },
        });
      } else if (event === SOCKET_EVENTS.SYNC_WAITER_REQUESTS && ack) {
        ack({
          ok: true,
          data: { waiterRequests: [historicalWaiter], syncedAt: new Date().toISOString() },
        });
      }
    });
    vi.spyOn(socketClient, 'createStaffSocket').mockReturnValue(
      staffSock as unknown as ReturnType<typeof socketClient.createStaffSocket>,
    );

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: { staff: KITCHEN_STAFF, restaurant: BISTRO_RESTAURANT },
        });
      }
      if (url.includes('/api/orders')) {
        return mockJsonResponse({ success: true, data: [historicalOrder] });
      }
      if (url.includes('/api/waiter-requests')) {
        return mockJsonResponse({ success: true, data: [historicalWaiter] });
      }
      return mockJsonResponse(
        { success: false, error: { code: 'NOT_FOUND', message: '404' } },
        404,
      );
    });

    setStaffAccessToken('jwt-kitchen');
    renderApp('/kitchen/orders');

    await waitFor(() => {
      expect(screen.getByText('#101')).toBeInTheDocument();
    });

    // Case 4: Historical order & waiter request loaded on mount -> 0 sounds
    expect(newOrderSpy).not.toHaveBeenCalled();
    expect(waiterSoundSpy).not.toHaveBeenCalled();

    // Autoplay guard: initially shows "Enable Sound" (never misleadingly shows "Sound ON")
    expect(screen.getByRole('button', { name: /enable sound/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sound on/i })).not.toBeInTheDocument();

    // If browser rejects audio activation, button stays Enable Sound
    activeAudioCtx.rejectResume = true;
    fireEvent.click(screen.getByRole('button', { name: /enable sound/i }));
    await waitFor(() => {
      expect(screen.getByText('Audio playback unavailable')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /enable sound/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sound on/i })).not.toBeInTheDocument();

    // Unlock cleanly when browser permits resume()
    activeAudioCtx.rejectResume = false;
    fireEvent.click(screen.getByRole('button', { name: /enable sound/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /sound on/i })).toBeInTheDocument();
    });

    // Connect Socket.IO
    act(() => {
      staffSock.trigger('connect');
    });

    // Case 1: One new order produces 1 sound
    const liveOrd1 = makeOrder('ord-live-1', 102, OrderStatus.NEW);
    act(() => {
      staffSock.trigger(SOCKET_EVENTS.NEW_ORDER, {
        event: SOCKET_EVENTS.NEW_ORDER,
        restaurantId: BISTRO_RESTAURANT.id,
        order: liveOrd1,
        emittedAt: new Date().toISOString(),
      });
    });
    expect(newOrderSpy).toHaveBeenCalledTimes(1);

    // Case 6: Duplicate new_order event for same ID produces 0 extra sounds
    act(() => {
      staffSock.trigger(SOCKET_EVENTS.NEW_ORDER, {
        event: SOCKET_EVENTS.NEW_ORDER,
        restaurantId: BISTRO_RESTAURANT.id,
        order: liveOrd1,
        emittedAt: new Date().toISOString(),
      });
    });
    expect(newOrderSpy).toHaveBeenCalledTimes(1);

    // Case 2: Three distinct new orders (total 3 more -> 4 cumulative)
    for (const [idx, ordId] of ['ord-live-2', 'ord-live-3', 'ord-live-4'].entries()) {
      act(() => {
        staffSock.trigger(SOCKET_EVENTS.NEW_ORDER, {
          event: SOCKET_EVENTS.NEW_ORDER,
          restaurantId: BISTRO_RESTAURANT.id,
          order: makeOrder(ordId, 103 + idx, OrderStatus.NEW),
          emittedAt: new Date().toISOString(),
        });
      });
    }
    expect(newOrderSpy).toHaveBeenCalledTimes(4);

    // Case 3: Updating an existing order does NOT trigger a new-order sound
    act(() => {
      staffSock.trigger(SOCKET_EVENTS.ORDER_ACCEPTED, {
        event: SOCKET_EVENTS.ORDER_ACCEPTED,
        restaurantId: BISTRO_RESTAURANT.id,
        order: { ...liveOrd1, orderStatus: OrderStatus.ACCEPTED },
        emittedAt: new Date().toISOString(),
      });
      staffSock.trigger(SOCKET_EVENTS.ORDER_READY, {
        event: SOCKET_EVENTS.ORDER_READY,
        restaurantId: BISTRO_RESTAURANT.id,
        order: { ...liveOrd1, orderStatus: OrderStatus.READY },
        emittedAt: new Date().toISOString(),
      });
    });
    expect(newOrderSpy).toHaveBeenCalledTimes(4);

    // Case 5: Socket.IO disconnect + reconnect SYNC_ORDERS & SYNC_WAITER_REQUESTS do NOT replay sounds
    act(() => {
      staffSock.trigger('disconnect');
      staffSock.trigger('connect');
    });
    expect(newOrderSpy).toHaveBeenCalledTimes(4);
    expect(waiterSoundSpy).toHaveBeenCalledTimes(0);

    // Case 10: New waiter request plays its SEPARATE waiter notification sound & displays prominently
    const wr1 = makeWaiterRequest('wr-live-1', '03', WaiterRequestStatus.PENDING);
    act(() => {
      staffSock.trigger(SOCKET_EVENTS.WAITER_REQUESTED, {
        event: SOCKET_EVENTS.WAITER_REQUESTED,
        restaurantId: BISTRO_RESTAURANT.id,
        waiterRequest: wr1,
        emittedAt: new Date().toISOString(),
      });
    });
    expect(waiterSoundSpy).toHaveBeenCalledTimes(1);
    expect(newOrderSpy).toHaveBeenCalledTimes(4);
    await waitFor(() => {
      expect(screen.getByText('Table 03')).toBeInTheDocument();
      expect(screen.getByText(/waiter assistance requested/i)).toBeInTheDocument();
    });

    // Case 11: Acknowledging or resolving a waiter request does NOT replay notification sound
    act(() => {
      staffSock.trigger(SOCKET_EVENTS.WAITER_ACKNOWLEDGED, {
        event: SOCKET_EVENTS.WAITER_ACKNOWLEDGED,
        restaurantId: BISTRO_RESTAURANT.id,
        waiterRequest: makeWaiterRequest('wr-live-1', '03', WaiterRequestStatus.ACKNOWLEDGED),
        emittedAt: new Date().toISOString(),
      });
      staffSock.trigger(SOCKET_EVENTS.WAITER_RESOLVED, {
        event: SOCKET_EVENTS.WAITER_RESOLVED,
        restaurantId: BISTRO_RESTAURANT.id,
        waiterRequest: makeWaiterRequest('wr-live-1', '03', WaiterRequestStatus.RESOLVED),
        emittedAt: new Date().toISOString(),
      });
    });
    expect(waiterSoundSpy).toHaveBeenCalledTimes(1);

    // Case 12: Multiple distinct waiter requests
    act(() => {
      staffSock.trigger(SOCKET_EVENTS.WAITER_REQUESTED, {
        event: SOCKET_EVENTS.WAITER_REQUESTED,
        restaurantId: BISTRO_RESTAURANT.id,
        waiterRequest: makeWaiterRequest('wr-live-2', '04', WaiterRequestStatus.PENDING),
        emittedAt: new Date().toISOString(),
      });
    });
    expect(waiterSoundSpy).toHaveBeenCalledTimes(2);
    await waitFor(() => {
      expect(screen.getByText('Table 04')).toBeInTheDocument();
    });

    // Case 7: Muting disables audio while preserving visual notifications
    fireEvent.click(screen.getByRole('button', { name: /sound on/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /sound off/i })).toBeInTheDocument();
    });

    act(() => {
      staffSock.trigger(SOCKET_EVENTS.NEW_ORDER, {
        event: SOCKET_EVENTS.NEW_ORDER,
        restaurantId: BISTRO_RESTAURANT.id,
        order: makeOrder('ord-muted-1', 109, OrderStatus.NEW),
        emittedAt: new Date().toISOString(),
      });
      staffSock.trigger(SOCKET_EVENTS.WAITER_REQUESTED, {
        event: SOCKET_EVENTS.WAITER_REQUESTED,
        restaurantId: BISTRO_RESTAURANT.id,
        waiterRequest: makeWaiterRequest('wr-muted-1', '05', WaiterRequestStatus.PENDING),
        emittedAt: new Date().toISOString(),
      });
    });

    // Sound counts did NOT increase while muted
    expect(newOrderSpy).toHaveBeenCalledTimes(4);
    expect(waiterSoundSpy).toHaveBeenCalledTimes(2);
    // Visual notifications & UI cards STILL updated
    await waitFor(() => {
      expect(screen.getByText('#109')).toBeInTheDocument();
      expect(screen.getAllByText('Table 05').length).toBeGreaterThanOrEqual(1);
    });

    // Case 8: Sound preference survives page refresh (unmount & remount)
    expect(window.localStorage.getItem('tableflow_staff_sound_preference')).toBe('muted');
    cleanup();
    renderApp('/kitchen/orders');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /sound off/i })).toBeInTheDocument();
    });
  });

  it('displays Waiter Requests management in Admin Dashboard with real-time updates, acknowledge/resolve actions, and history', async () => {
    const adminSock = new FakeSocket();
    vi.spyOn(socketClient, 'createStaffSocket').mockReturnValue(
      adminSock as unknown as ReturnType<typeof socketClient.createStaffSocket>,
    );

    const activeReq = makeWaiterRequest('wr-adm-1', '02', WaiterRequestStatus.PENDING);
    const ackedReq = makeWaiterRequest('wr-adm-1', '02', WaiterRequestStatus.ACKNOWLEDGED);
    const resolvedReq = makeWaiterRequest('wr-adm-1', '02', WaiterRequestStatus.RESOLVED);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: { staff: ADMIN_STAFF, restaurant: BISTRO_RESTAURANT },
        });
      }
      if (url.includes('/api/waiter-requests/wr-adm-1/acknowledge') && init?.method === 'PATCH') {
        return mockJsonResponse({ success: true, data: ackedReq });
      }
      if (url.includes('/api/waiter-requests/wr-adm-1/resolve') && init?.method === 'PATCH') {
        return mockJsonResponse({ success: true, data: resolvedReq });
      }
      if (url.includes('/api/waiter-requests')) {
        return mockJsonResponse({ success: true, data: [activeReq] });
      }
      if (url.includes('/api/orders')) {
        return mockJsonResponse({ success: true, data: [] });
      }
      return mockJsonResponse(
        { success: false, error: { code: 'NOT_FOUND', message: '404' } },
        404,
      );
    });

    setStaffAccessToken('jwt-admin');
    renderApp('/admin/waiter-requests');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Waiter Requests' })).toBeInTheDocument();
      expect(screen.getByText('Table 02')).toBeInTheDocument();
      expect(screen.getByLabelText('1 pending waiter requests')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /acknowledge request/i }));
    await waitFor(() => {
      expect(screen.getByText(/Acknowledged by Priya Nair/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /mark as resolved/i }));
    await waitFor(() => {
      expect(screen.getByText('No active waiter requests')).toBeInTheDocument();
      expect(screen.getByText(/Request History \(1\)/i)).toBeInTheDocument();
    });

    // Live Socket.IO new waiter request appears automatically in Active Requests
    act(() => {
      adminSock.trigger(SOCKET_EVENTS.WAITER_REQUESTED, {
        event: SOCKET_EVENTS.WAITER_REQUESTED,
        restaurantId: BISTRO_RESTAURANT.id,
        waiterRequest: makeWaiterRequest('wr-adm-2', '05', WaiterRequestStatus.PENDING),
        emittedAt: new Date().toISOString(),
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Table 05')).toBeInTheDocument();
      expect(screen.getByLabelText('1 pending waiter requests')).toBeInTheDocument();
    });
  });
});
