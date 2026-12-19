import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  SOCKET_EVENTS,
  StaffRole,
  type CreateOrderResultDto,
  type OrderDetailDto,
  type OrderRealtimeEventName,
  type OrderRealtimeEventPayload,
  type PublicMenuByQrResponseDto,
  type RestaurantDto,
  type StaffDto,
} from '@restaurant-saas/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { ToastContainer } from '../components/ui/ToastContainer';
import { AuthProvider } from '../contexts/AuthContext';
import { CustomerQrProvider } from '../contexts/CustomerQrContext';
import { ToastProvider } from '../contexts/ToastContext';
import * as socketClient from '../services/socketClient';
import { setStaffAccessToken } from '../utils/storage';

class InteractiveFakeSocket {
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
  address: '42 Residency Road',
  phone: '+91-80-4123-9801',
  email: 'hello@bistrogusto.example.com',
  currency: 'INR',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const SPICE_RESTAURANT: RestaurantDto = {
  id: 'rest-spice',
  name: 'Spice Villa',
  slug: 'spice-villa',
  description: 'Regional curries and kebabs',
  logoUrl: null,
  address: '18 Jubilee Hills',
  phone: '+91-40-2355-7710',
  email: 'contact@spicevilla.example.com',
  currency: 'INR',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const BISTRO_MENU: PublicMenuByQrResponseDto = {
  restaurant: {
    id: BISTRO_RESTAURANT.id,
    name: BISTRO_RESTAURANT.name,
    slug: BISTRO_RESTAURANT.slug,
    description: BISTRO_RESTAURANT.description,
    logoUrl: null,
    address: BISTRO_RESTAURANT.address,
    phone: BISTRO_RESTAURANT.phone,
    currency: 'INR',
  },
  table: { id: 'table-b1', tableNumber: '01', capacity: 4 },
  settings: {
    allowPayAtCounter: true,
    allowCashAtTable: true,
    allowUpi: true,
    upiId: 'bistrogusto@okaxis',
    upiPayeeName: 'Bistro Gusto Hospitality',
    taxEnabled: true,
    taxPercentage: '5.00',
    serviceChargeEnabled: false,
    serviceChargePercentage: null,
  },
  categories: [
    {
      id: 'cat-b1',
      restaurantId: BISTRO_RESTAURANT.id,
      name: 'Starters',
      description: 'Tandoor plates',
      displayOrder: 1,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      items: [
        {
          id: 'item-paneer',
          restaurantId: BISTRO_RESTAURANT.id,
          categoryId: 'cat-b1',
          name: 'Paneer Tikka',
          description: 'Charcoal grilled cottage cheese',
          price: '280.00',
          imageUrl: null,
          isAvailable: true,
          isVegetarian: true,
          preparationTimeMinutes: 15,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'item-out-of-stock',
          restaurantId: BISTRO_RESTAURANT.id,
          categoryId: 'cat-b1',
          name: 'Seasonal Truffle Naan',
          description: 'Limited batch',
          price: '180.00',
          imageUrl: null,
          isAvailable: false,
          isVegetarian: true,
          preparationTimeMinutes: 10,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
  ],
};

const SPICE_MENU: PublicMenuByQrResponseDto = {
  restaurant: {
    id: SPICE_RESTAURANT.id,
    name: SPICE_RESTAURANT.name,
    slug: SPICE_RESTAURANT.slug,
    description: SPICE_RESTAURANT.description,
    logoUrl: null,
    address: SPICE_RESTAURANT.address,
    phone: SPICE_RESTAURANT.phone,
    currency: 'INR',
  },
  table: { id: 'table-s1', tableNumber: '01', capacity: 4 },
  settings: {
    allowPayAtCounter: true,
    allowCashAtTable: true,
    allowUpi: false,
    upiId: null,
    upiPayeeName: null,
    taxEnabled: true,
    taxPercentage: '5.00',
    serviceChargeEnabled: true,
    serviceChargePercentage: '5.00',
  },
  categories: [
    {
      id: 'cat-s1',
      restaurantId: SPICE_RESTAURANT.id,
      name: 'Curries',
      description: 'Slow cooked curries',
      displayOrder: 1,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      items: [
        {
          id: 'item-butter-chicken',
          restaurantId: SPICE_RESTAURANT.id,
          categoryId: 'cat-s1',
          name: 'Butter Chicken',
          description: 'Velvety tomato butter gravy',
          price: '390.00',
          imageUrl: null,
          isAvailable: true,
          isVegetarian: false,
          preparationTimeMinutes: 20,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
  ],
};

function makeStaff(id: string, restaurantId: string, name: string, role: StaffRole): StaffDto {
  return {
    id,
    restaurantId,
    name,
    email: `${role.toLowerCase()}@${restaurantId}.example.com`,
    role,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('Milestone 3.5 — Multi-Interface E2E Scenarios & Edge Cases', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('walks Customer, Kitchen, and Admin UIs through full Bistro Gusto & Spice Villa order lifecycles with strict isolation', async () => {
    const ordersById = new Map<string, OrderDetailDto>();
    const orderTokenById = new Map<string, string>();
    const staffTokens = new Map<string, { staff: StaffDto; restaurant: RestaurantDto }>([
      [
        'tok-bistro-kitchen',
        {
          staff: makeStaff('sk-b', BISTRO_RESTAURANT.id, 'Rohan Verma', StaffRole.KITCHEN),
          restaurant: BISTRO_RESTAURANT,
        },
      ],
      [
        'tok-bistro-owner',
        {
          staff: makeStaff('so-b', BISTRO_RESTAURANT.id, 'Aarav Mehta', StaffRole.OWNER),
          restaurant: BISTRO_RESTAURANT,
        },
      ],
      [
        'tok-spice-kitchen',
        {
          staff: makeStaff('sk-s', SPICE_RESTAURANT.id, 'Imran Khan', StaffRole.KITCHEN),
          restaurant: SPICE_RESTAURANT,
        },
      ],
    ]);

    const socketsByRestaurant = new Map<string, InteractiveFakeSocket[]>();
    const socketsByOrder = new Map<string, InteractiveFakeSocket[]>();

    const emitRealtime = (event: OrderRealtimeEventName, order: OrderDetailDto) => {
      const payload: OrderRealtimeEventPayload = {
        event,
        restaurantId: order.restaurantId,
        order,
        emittedAt: new Date().toISOString(),
      };
      for (const sock of socketsByRestaurant.get(order.restaurantId) ?? []) {
        sock.trigger(event, payload);
      }
      for (const sock of socketsByOrder.get(order.id) ?? []) {
        sock.trigger(event, payload);
      }
    };

    vi.spyOn(socketClient, 'createCustomerOrderSocket').mockImplementation((params) => {
      const sock = new InteractiveFakeSocket((event, payload, ack) => {
        if (event === SOCKET_EVENTS.SYNC_ORDER && ack) {
          const ord = ordersById.get(params.orderId);
          if (ord && orderTokenById.get(params.orderId) === params.orderToken) {
            ack({ ok: true, data: { order: ord, syncedAt: new Date().toISOString() } });
          } else {
            ack({ ok: false, error: { code: 'FORBIDDEN', message: 'Denied' } });
          }
        }
        if (event === SOCKET_EVENTS.JOIN_ORDER_ROOM && payload && ack) {
          const ord = ordersById.get(params.orderId);
          ack({ ok: Boolean(ord), data: { room: `order:${params.orderId}`, order: ord } });
        }
      });
      const existing = socketsByOrder.get(params.orderId) ?? [];
      socketsByOrder.set(params.orderId, [...existing, sock]);
      queueMicrotask(() => act(() => sock.trigger('connect')));
      return sock as unknown as ReturnType<typeof socketClient.createCustomerOrderSocket>;
    });

    vi.spyOn(socketClient, 'createStaffSocket').mockImplementation((token) => {
      const identity = staffTokens.get(token);
      const sock = new InteractiveFakeSocket((event, _payload, ack) => {
        if (event === SOCKET_EVENTS.SYNC_ORDERS && identity && ack) {
          const restaurantOrders = [...ordersById.values()].filter(
            (o) => o.restaurantId === identity.restaurant.id,
          );
          ack({
            ok: true,
            data: { orders: restaurantOrders, syncedAt: new Date().toISOString() },
          });
        }
      });
      if (identity) {
        const list = socketsByRestaurant.get(identity.restaurant.id) ?? [];
        socketsByRestaurant.set(identity.restaurant.id, [...list, sock]);
        queueMicrotask(() => act(() => sock.trigger('connect')));
      }
      return sock as unknown as ReturnType<typeof socketClient.createStaffSocket>;
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization;
      const bearer = authHeader?.replace('Bearer ', '') ?? '';
      const identity = staffTokens.get(bearer);

      if (url.includes('/api/auth/me')) {
        if (!identity) {
          return mockJsonResponse(
            { success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid' } },
            401,
          );
        }
        return mockJsonResponse({ success: true, data: identity });
      }

      if (url.endsWith('/api/public/qr/qr-bistro-01')) {
        return mockJsonResponse({ success: true, data: BISTRO_MENU });
      }
      if (url.endsWith('/api/public/qr/qr-spice-01')) {
        return mockJsonResponse({ success: true, data: SPICE_MENU });
      }

      if (url.includes('/api/public/qr/') && url.endsWith('/orders') && init?.method === 'POST') {
        const isSpice = url.includes('qr-spice-01');
        const body = JSON.parse(init.body as string) as { paymentMethod: PaymentMethod };
        const id = isSpice ? 'ord-spice-e2e' : 'ord-bistro-e2e';
        const restaurantId = isSpice ? SPICE_RESTAURANT.id : BISTRO_RESTAURANT.id;
        const order: OrderDetailDto = {
          id,
          restaurantId,
          tableId: isSpice ? 'table-s1' : 'table-b1',
          orderNumber: isSpice ? 502 : 501,
          orderStatus: OrderStatus.NEW,
          paymentStatus: PaymentStatus.PENDING,
          paymentMethod: body.paymentMethod,
          subtotal: isSpice ? '390.00' : '280.00',
          taxAmount: isSpice ? '19.50' : '14.00',
          serviceCharge: isSpice ? '19.50' : '0.00',
          discountAmount: '0.00',
          totalAmount: isSpice ? '429.00' : '294.00',
          idempotencyKey: 'idem-e2e',
          specialInstructions: null,
          createdAt: '2026-12-18T12:00:00.000Z',
          updatedAt: '2026-12-18T12:00:00.000Z',
          table: { id: isSpice ? 'table-s1' : 'table-b1', tableNumber: '01' },
          items: [
            {
              id: `oi-${id}`,
              restaurantId,
              orderId: id,
              menuItemId: isSpice ? 'item-butter-chicken' : 'item-paneer',
              quantity: 1,
              itemName: isSpice ? 'Butter Chicken' : 'Paneer Tikka',
              unitPrice: isSpice ? '390.00' : '280.00',
              totalPrice: isSpice ? '390.00' : '280.00',
              specialInstructions: null,
            },
          ],
          payments: [
            {
              id: `pay-${id}`,
              restaurantId,
              orderId: id,
              paymentMethod: body.paymentMethod,
              amount: isSpice ? '429.00' : '294.00',
              status: PaymentStatus.PENDING,
              transactionReference: null,
              verifiedByStaffId: null,
              verifiedAt: null,
              createdAt: '2026-12-18T12:00:00.000Z',
              updatedAt: '2026-12-18T12:00:00.000Z',
            },
          ],
        };
        ordersById.set(id, order);
        const orderToken = `otok-${id}`;
        orderTokenById.set(id, orderToken);
        const resPayload: CreateOrderResultDto = {
          order,
          deduplicated: false,
          customerOrderToken: orderToken,
        };
        emitRealtime(SOCKET_EVENTS.NEW_ORDER, order);
        return mockJsonResponse({ success: true, data: resPayload }, 201);
      }

      if (url.includes('/api/public/qr/') && url.includes('/orders/')) {
        const orderId = url.split('/orders/')[1];
        const ord = orderId ? ordersById.get(orderId) : undefined;
        if (!ord) {
          return mockJsonResponse(
            { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } },
            404,
          );
        }
        return mockJsonResponse({ success: true, data: ord });
      }

      if (url.match(/\/api\/orders\/[^/]+\/status$/) && init?.method === 'PATCH') {
        const orderId = url.split('/api/orders/')[1]?.split('/status')[0] ?? '';
        const existing = ordersById.get(orderId);
        if (!existing || !identity || existing.restaurantId !== identity.restaurant.id) {
          return mockJsonResponse(
            { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } },
            404,
          );
        }
        const { orderStatus } = JSON.parse(init.body as string) as { orderStatus: OrderStatus };
        const updated = { ...existing, orderStatus };
        ordersById.set(orderId, updated);
        const evMap: Record<OrderStatus, OrderRealtimeEventName> = {
          NEW: SOCKET_EVENTS.NEW_ORDER,
          ACCEPTED: SOCKET_EVENTS.ORDER_ACCEPTED,
          PREPARING: SOCKET_EVENTS.ORDER_PREPARING,
          READY: SOCKET_EVENTS.ORDER_READY,
          SERVED: SOCKET_EVENTS.ORDER_SERVED,
          CANCELLED: SOCKET_EVENTS.ORDER_CANCELLED,
        };
        emitRealtime(evMap[orderStatus], updated);
        return mockJsonResponse({ success: true, data: updated });
      }

      if (url.includes('/payment-audit')) {
        return mockJsonResponse({ success: true, data: [] });
      }

      if (url.match(/\/api\/orders\/[^/]+\/payment$/) && init?.method === 'PATCH') {
        const orderId = url.split('/api/orders/')[1]?.split('/payment')[0] ?? '';
        const existing = ordersById.get(orderId);
        if (!existing || !identity || existing.restaurantId !== identity.restaurant.id) {
          return mockJsonResponse(
            { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } },
            404,
          );
        }
        const { status, transactionReference } = JSON.parse(init.body as string) as {
          status: PaymentStatus;
          transactionReference?: string | null;
        };
        const firstPay = existing.payments[0];
        const updated: OrderDetailDto = {
          ...existing,
          paymentStatus: status,
          payments: firstPay
            ? [{ ...firstPay, status, transactionReference: transactionReference ?? null }]
            : [],
        };
        ordersById.set(orderId, updated);
        emitRealtime(SOCKET_EVENTS.PAYMENT_UPDATED, updated);
        return mockJsonResponse({ success: true, data: updated });
      }

      if (url.includes('/api/orders')) {
        if (!identity) {
          return mockJsonResponse(
            { success: false, error: { code: 'UNAUTHORIZED', message: 'No auth' } },
            401,
          );
        }
        const tenantOrders = [...ordersById.values()].filter(
          (o) => o.restaurantId === identity.restaurant.id,
        );
        return mockJsonResponse({ success: true, data: tenantOrders });
      }

      throw new Error(`Unhandled URL: ${url}`);
    });

    // 1. Customer browses Bistro Gusto menu via QR, adds Paneer Tikka, selects UPI, and places order
    const customerView = renderApp('/menu/qr-bistro-01');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Bistro Gusto' })).toBeInTheDocument();
      expect(screen.getByText('Paneer Tikka')).toBeInTheDocument();
    });

    const paneerCard = screen.getByText('Paneer Tikka').closest('article');
    if (!paneerCard) {
      throw new Error('Paneer card missing');
    }
    fireEvent.click(within(paneerCard).getByRole('button', { name: /^Add$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Review & Checkout/i }));
    fireEvent.click(screen.getByRole('button', { name: /Pay via UPI/i }));
    fireEvent.click(screen.getByRole('button', { name: /Place Order/i }));

    await waitFor(() => {
      const customerMain = within(customerView.container).getByRole('main');
      expect(
        within(customerMain).getByRole('heading', { name: /Order #501/i }),
      ).toBeInTheDocument();
      expect(within(customerMain).getByText('Payment Verification Pending')).toBeInTheDocument();
      expect(within(customerMain).getAllByText('Pending').length).toBeGreaterThanOrEqual(1);
      const upiHref = within(customerMain)
        .getByRole('link', { name: /via upi/i })
        .getAttribute('href');
      expect(upiHref).toContain('pa=bistrogusto%40okaxis');
      expect(upiHref).toContain('am=294.00');
      expect(upiHref).toContain('tr=ORD-501');
    });

    // 2. Mount Bistro Kitchen & Bistro Admin alongside Customer tracking view
    setStaffAccessToken('tok-bistro-kitchen');
    const bistroKitchenView = renderApp('/kitchen/orders');

    await waitFor(() => {
      expect(within(bistroKitchenView.container).getByText('#501')).toBeInTheDocument();
    });

    // Kitchen accepts -> preparing -> ready -> updates Customer UI live!
    fireEvent.click(
      within(bistroKitchenView.container).getByRole('button', { name: /Accept Order/i }),
    );
    await waitFor(() => {
      const customerMain = within(customerView.container).getByRole('main');
      expect(within(customerMain).getAllByText('Accepted').length).toBeGreaterThanOrEqual(2);
    });

    fireEvent.click(
      within(bistroKitchenView.container).getByRole('button', { name: /Start Preparing/i }),
    );
    await waitFor(() => {
      const customerMain = within(customerView.container).getByRole('main');
      expect(within(customerMain).getAllByText('Preparing').length).toBeGreaterThanOrEqual(2);
    });

    fireEvent.click(
      within(bistroKitchenView.container).getByRole('button', { name: /Mark Ready/i }),
    );
    await waitFor(() => {
      const customerMain = within(customerView.container).getByRole('main');
      expect(within(customerMain).getAllByText('Ready').length).toBeGreaterThanOrEqual(2);
    });

    // 3. Bistro Admin verifies UPI payment -> Customer shows Paid while prep status stays Ready -> Kitchen marks Served
    setStaffAccessToken('tok-bistro-owner');
    const bistroAdminView = renderApp('/admin/payments');
    await waitFor(() => {
      expect(within(bistroAdminView.container).getByText('#501')).toBeInTheDocument();
    });

    fireEvent.click(
      within(bistroAdminView.container).getByRole('button', { name: /Verify \/ Update/i }),
    );
    const modal = within(bistroAdminView.container).getByRole('dialog');
    fireEvent.click(within(modal).getByRole('button', { name: 'Paid' }));
    fireEvent.change(within(modal).getByLabelText(/Transaction \/ Receipt Reference/i), {
      target: { value: 'UTR-E2E-UI-1' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Save Payment Status' }));

    await waitFor(() => {
      const customerMain = within(customerView.container).getByRole('main');
      expect(within(customerMain).getAllByText('Paid').length).toBeGreaterThanOrEqual(1);
      expect(within(customerMain).getAllByText('Ready').length).toBeGreaterThanOrEqual(2);
    });

    fireEvent.click(
      within(bistroKitchenView.container).getByRole('button', { name: /Mark Served/i }),
    );
    await waitFor(() => {
      const customerMain = within(customerView.container).getByRole('main');
      expect(within(customerMain).getAllByText('Served').length).toBeGreaterThanOrEqual(2);
    });

    bistroAdminView.unmount();

    // 4. Repeat with Spice Villa: independent menu, UPI hidden (disabled), isolated from Bistro Kitchen
    window.sessionStorage.clear();
    const spiceCustomerView = renderApp('/menu/qr-spice-01');
    await waitFor(() => {
      expect(
        within(spiceCustomerView.container).getByRole('heading', { name: 'Spice Villa' }),
      ).toBeInTheDocument();
      expect(within(spiceCustomerView.container).getByText('Butter Chicken')).toBeInTheDocument();
    });

    const butterCard = within(spiceCustomerView.container)
      .getByText('Butter Chicken')
      .closest('article');
    if (!butterCard) {
      throw new Error('Butter Chicken card missing');
    }
    fireEvent.click(within(butterCard).getByRole('button', { name: /^Add$/i }));
    fireEvent.click(
      within(spiceCustomerView.container).getByRole('button', { name: /Review & Checkout/i }),
    );

    // UPI disabled in Spice Villa -> option must NOT appear
    expect(
      within(spiceCustomerView.container).queryByRole('button', { name: /Pay via UPI/i }),
    ).not.toBeInTheDocument();

    fireEvent.click(
      within(spiceCustomerView.container).getByRole('button', { name: /Cash at Table/i }),
    );
    fireEvent.click(
      within(spiceCustomerView.container).getByRole('button', { name: /Place Order/i }),
    );

    await waitFor(() => {
      expect(
        within(spiceCustomerView.container).getByRole('heading', { name: /Order #502/i }),
      ).toBeInTheDocument();
    });

    // Switch Bistro Kitchen to Active tab if needed & assert Order #502 NEVER appears in Bistro Gusto
    expect(within(bistroKitchenView.container).queryByText('#502')).not.toBeInTheDocument();

    // Spice Villa Kitchen receives #502
    setStaffAccessToken('tok-spice-kitchen');
    const spiceKitchenView = renderApp('/kitchen/orders');
    await waitFor(() => {
      expect(within(spiceKitchenView.container).getByText('#502')).toBeInTheDocument();
      expect(within(spiceKitchenView.container).queryByText('#501')).not.toBeInTheDocument();
    });
  });

  it('handles empty menu, unavailable food item, invalid QR token, failed API request, and duplicate order idempotency', async () => {
    let failNextSubmit = true;
    const seenKeys: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.endsWith('/api/public/qr/qr-empty')) {
        return mockJsonResponse({
          success: true,
          data: { ...BISTRO_MENU, categories: [] },
        });
      }
      if (url.endsWith('/api/public/qr/qr-invalid')) {
        return mockJsonResponse(
          {
            success: false,
            error: { code: 'QR_NOT_FOUND', message: 'Invalid or inactive table QR.' },
          },
          404,
        );
      }
      if (url.endsWith('/api/public/qr/qr-bistro-01')) {
        return mockJsonResponse({ success: true, data: BISTRO_MENU });
      }
      if (url.endsWith('/api/public/qr/qr-bistro-01/orders') && init?.method === 'POST') {
        const headers = init.headers as Record<string, string> | undefined;
        const idemKey = headers?.['Idempotency-Key'] ?? '';
        seenKeys.push(idemKey);

        if (failNextSubmit) {
          failNextSubmit = false;
          return mockJsonResponse(
            {
              success: false,
              error: { code: 'INTERNAL_ERROR', message: 'Temporary database interruption.' },
            },
            500,
          );
        }

        const order: OrderDetailDto = {
          id: 'ord-retry-ok',
          restaurantId: BISTRO_RESTAURANT.id,
          tableId: 'table-b1',
          orderNumber: 610,
          orderStatus: OrderStatus.NEW,
          paymentStatus: PaymentStatus.PENDING,
          paymentMethod: PaymentMethod.PAY_AT_COUNTER,
          subtotal: '280.00',
          taxAmount: '14.00',
          serviceCharge: '0.00',
          discountAmount: '0.00',
          totalAmount: '294.00',
          idempotencyKey: idemKey,
          specialInstructions: null,
          createdAt: '2026-12-18T12:00:00.000Z',
          updatedAt: '2026-12-18T12:00:00.000Z',
          table: { id: 'table-b1', tableNumber: '01' },
          items: [],
          payments: [],
        };
        return mockJsonResponse(
          {
            success: true,
            data: { order, deduplicated: true, customerOrderToken: 'otok-retry' },
          },
          200,
        );
      }
      if (url.includes('/orders/ord-retry-ok')) {
        return mockJsonResponse({
          success: true,
          data: {
            id: 'ord-retry-ok',
            restaurantId: BISTRO_RESTAURANT.id,
            tableId: 'table-b1',
            orderNumber: 610,
            orderStatus: OrderStatus.NEW,
            paymentStatus: PaymentStatus.PENDING,
            paymentMethod: PaymentMethod.PAY_AT_COUNTER,
            subtotal: '280.00',
            taxAmount: '14.00',
            serviceCharge: '0.00',
            discountAmount: '0.00',
            totalAmount: '294.00',
            idempotencyKey: seenKeys[0] ?? 'idem',
            specialInstructions: null,
            createdAt: '2026-12-18T12:00:00.000Z',
            updatedAt: '2026-12-18T12:00:00.000Z',
            table: { id: 'table-b1', tableNumber: '01' },
            items: [],
            payments: [],
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    vi.spyOn(socketClient, 'createCustomerOrderSocket').mockReturnValue(
      new InteractiveFakeSocket() as unknown as ReturnType<
        typeof socketClient.createCustomerOrderSocket
      >,
    );

    // 1. Empty menu
    const emptyView = renderApp('/menu/qr-empty');
    await waitFor(() => {
      expect(screen.getByText('Menu is currently empty')).toBeInTheDocument();
    });
    emptyView.unmount();

    // 2. Invalid QR token
    const invalidView = renderApp('/menu/qr-invalid');
    await waitFor(() => {
      expect(screen.getByText('Unable to open table menu')).toBeInTheDocument();
      expect(screen.getByText(/Invalid or inactive table QR/i)).toBeInTheDocument();
    });
    invalidView.unmount();

    // 3. Unavailable item + Failed API submission retry preserving the exact same Idempotency-Key
    renderApp('/menu/qr-bistro-01');
    await waitFor(() => {
      expect(screen.getByText('Seasonal Truffle Naan')).toBeInTheDocument();
    });

    const unavailableCard = screen.getByText('Seasonal Truffle Naan').closest('article');
    if (!unavailableCard) {
      throw new Error('Unavailable card missing');
    }
    expect(within(unavailableCard).getByRole('button', { name: 'Unavailable' })).toBeDisabled();

    const paneerCard = screen.getByText('Paneer Tikka').closest('article');
    if (!paneerCard) {
      throw new Error('Paneer card missing');
    }
    fireEvent.click(within(paneerCard).getByRole('button', { name: /^Add$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Review & Checkout/i }));

    // First attempt fails with 500 -> cart stays open & error banner shown
    fireEvent.click(screen.getByRole('button', { name: /Place Order/i }));
    await waitFor(() => {
      expect(screen.getByText(/Temporary database interruption/i)).toBeInTheDocument();
    });

    // Retry submits with the exact same Idempotency-Key and handles deduplicated: true cleanly
    fireEvent.click(screen.getByRole('button', { name: /Place Order/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Order #610/i })).toBeInTheDocument();
    });
    expect(seenKeys).toHaveLength(2);
    expect(seenKeys[0]).toBeTruthy();
    expect(seenKeys[0]).toBe(seenKeys[1]);
  });

  it('supports Socket.IO disconnection & reconnection sync, expired auth token redirect, role guards, and responsive mobile nav', async () => {
    const staffSock = new InteractiveFakeSocket((event, _payload, ack) => {
      if (event === SOCKET_EVENTS.SYNC_ORDERS && ack) {
        ack({
          ok: true,
          data: {
            orders: [
              {
                id: 'ord-sync',
                restaurantId: BISTRO_RESTAURANT.id,
                tableId: 'table-b1',
                orderNumber: 777,
                orderStatus: OrderStatus.READY,
                paymentStatus: PaymentStatus.PENDING,
                paymentMethod: PaymentMethod.PAY_AT_COUNTER,
                subtotal: '280.00',
                taxAmount: '14.00',
                serviceCharge: '0.00',
                discountAmount: '0.00',
                totalAmount: '294.00',
                idempotencyKey: 'idem-sync',
                specialInstructions: null,
                createdAt: '2026-12-18T12:00:00.000Z',
                updatedAt: '2026-12-18T12:00:00.000Z',
                table: { id: 'table-b1', tableNumber: '01' },
                items: [],
                payments: [],
              },
            ],
            syncedAt: new Date().toISOString(),
          },
        });
      }
    });
    vi.spyOn(socketClient, 'createStaffSocket').mockReturnValue(
      staffSock as unknown as ReturnType<typeof socketClient.createStaffSocket>,
    );

    let expireOrdersCall = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: {
            staff: makeStaff('so-1', BISTRO_RESTAURANT.id, 'Aarav Mehta', StaffRole.OWNER),
            restaurant: BISTRO_RESTAURANT,
          },
        });
      }
      if (url.includes('/api/orders')) {
        if (expireOrdersCall) {
          return mockJsonResponse(
            { success: false, error: { code: 'TOKEN_EXPIRED', message: 'JWT expired' } },
            401,
          );
        }
        return mockJsonResponse({ success: true, data: [] });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    setStaffAccessToken('jwt-owner-token');
    const adminView = renderApp('/admin/orders');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Order Management' })).toBeInTheDocument();
    });

    // Responsive mobile menu drawer toggle works cleanly
    const mobileToggle = screen.getByRole('button', { name: 'Open navigation menu' });
    fireEvent.click(mobileToggle);
    expect(screen.getByRole('button', { name: 'Close navigation menu' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Admin Navigation' });
    expect(nav.className).toContain('block');

    // Simulate Socket.IO disconnect -> indicator updates -> reconnect triggers SYNC_ORDERS resync
    act(() => {
      staffSock.trigger('connect');
    });
    await waitFor(() => {
      expect(screen.getByText('Live')).toBeInTheDocument();
    });

    act(() => {
      staffSock.trigger('disconnect');
    });
    await waitFor(() => {
      expect(screen.getByText('Reconnecting...')).toBeInTheDocument();
    });

    act(() => {
      staffSock.trigger('connect');
    });
    await waitFor(() => {
      expect(screen.getByText('#777')).toBeInTheDocument();
    });

    // Simulate expired JWT on Refresh (401) -> clears sessionStorage & redirects to /admin/login
    expireOrdersCall = true;
    fireEvent.click(screen.getByRole('button', { name: /Refresh/i }));

    await waitFor(() => {
      expect(window.sessionStorage.getItem('tableflow_staff_access_token')).toBeNull();
      expect(screen.getByRole('button', { name: /Sign In to Admin/i })).toBeInTheDocument();
    });
    adminView.unmount();

    // Unauthorized role access: KITCHEN cannot open /admin/settings
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: {
            staff: makeStaff('sk-1', BISTRO_RESTAURANT.id, 'Rohan Verma', StaffRole.KITCHEN),
            restaurant: BISTRO_RESTAURANT,
          },
        });
      }
      if (url.includes('/api/orders')) {
        return mockJsonResponse({ success: true, data: [] });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    setStaffAccessToken('jwt-kitchen-token');
    renderApp('/admin/settings');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Access Restricted' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Go to Kitchen Display' })).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Restaurant Settings' }),
      ).not.toBeInTheDocument();
    });
  });
});
