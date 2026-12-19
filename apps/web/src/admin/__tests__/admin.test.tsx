import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  SOCKET_EVENTS,
  StaffRole,
  type MenuCategoryDto,
  type MenuItemDto,
  type OrderDetailDto,
  type RestaurantDto,
  type RestaurantSettingsDto,
  type StaffDto,
  type TableDto,
} from '@restaurant-saas/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import QRCode from 'qrcode';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../App';
import { ToastContainer } from '../../components/ui/ToastContainer';
import { AuthProvider } from '../../contexts/AuthContext';
import { CustomerQrProvider } from '../../contexts/CustomerQrContext';
import { ToastProvider } from '../../contexts/ToastContext';
import * as socketClient from '../../services/socketClient';
import { setStaffAccessToken } from '../../utils/storage';

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn(),
  },
}));

class FakeStaffSocket {
  private listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  public emitted: Array<{ event: string; payload: unknown; ack?: (...args: unknown[]) => void }> =
    [];
  public connected = false;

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

function renderAdminApp(initialRoute: string) {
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

const OWNER_STAFF: StaffDto = {
  id: 'staff-owner-1',
  restaurantId: 'rest-bistro',
  name: 'Aarav Mehta',
  email: 'owner@bistrogusto.example.com',
  role: StaffRole.OWNER,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const BASE_RESTAURANT: RestaurantDto = {
  id: 'rest-bistro',
  name: 'Bistro Gusto',
  slug: 'bistro-gusto',
  description: 'Modern Indian dining experience',
  logoUrl: null,
  address: '42 MG Road, Bengaluru',
  phone: '+91-80-12345678',
  email: 'hello@bistrogusto.example.com',
  currency: 'INR',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const BASE_SETTINGS: RestaurantSettingsDto = {
  id: 'settings-bistro',
  restaurantId: 'rest-bistro',
  allowPayAtCounter: true,
  allowCashAtTable: true,
  allowUpi: true,
  upiId: 'bistrogusto@upi',
  upiPayeeName: 'Bistro Gusto',
  taxEnabled: true,
  taxPercentage: '5.00',
  serviceChargeEnabled: false,
  serviceChargePercentage: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function makeOrder(
  overrides: Partial<OrderDetailDto> & { id: string; orderNumber: number },
): OrderDetailDto {
  const { id, orderNumber, ...rest } = overrides;
  return {
    id,
    restaurantId: 'rest-bistro',
    tableId: 'table-1',
    orderNumber,
    orderStatus: OrderStatus.NEW,
    paymentStatus: PaymentStatus.PENDING,
    paymentMethod: PaymentMethod.UPI,
    subtotal: '280.00',
    taxAmount: '14.00',
    serviceCharge: '0.00',
    discountAmount: '0.00',
    totalAmount: '294.00',
    idempotencyKey: `idem-${id}`,
    specialInstructions: null,
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
    table: { id: 'table-1', tableNumber: '01' },
    items: [
      {
        id: `oi-${id}`,
        restaurantId: 'rest-bistro',
        orderId: id,
        menuItemId: 'item-1',
        quantity: 1,
        itemName: 'Paneer Tikka',
        unitPrice: '280.00',
        totalPrice: '280.00',
        specialInstructions: null,
      },
    ],
    payments: [
      {
        id: `pay-${id}`,
        restaurantId: 'rest-bistro',
        orderId: id,
        paymentMethod: PaymentMethod.UPI,
        amount: '294.00',
        status: PaymentStatus.PENDING,
        transactionReference: null,
        verifiedByStaffId: null,
        verifiedAt: null,
        createdAt: '2026-12-18T10:00:00.000Z',
        updatedAt: '2026-12-18T10:00:00.000Z',
      },
    ],
    ...rest,
  };
}

describe('Milestone 3.4 — Admin Dashboard', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
    vi.mocked(QRCode.toDataURL).mockImplementation(async () => 'data:image/png;base64,FAKEQRDATA');
    setStaffAccessToken('jwt-owner-token');
  });

  it('displays dashboard metrics and updates counts in real time on Socket.IO new_order', async () => {
    const fakeSocket = new FakeStaffSocket();
    vi.spyOn(socketClient, 'createStaffSocket').mockReturnValue(
      fakeSocket as unknown as ReturnType<typeof socketClient.createStaffSocket>,
    );

    const initialOrders: OrderDetailDto[] = [
      makeOrder({
        id: 'ord-1',
        orderNumber: 101,
        orderStatus: OrderStatus.NEW,
        paymentStatus: PaymentStatus.PENDING,
      }),
      makeOrder({
        id: 'ord-2',
        orderNumber: 102,
        orderStatus: OrderStatus.PREPARING,
        paymentStatus: PaymentStatus.PENDING,
      }),
      makeOrder({
        id: 'ord-3',
        orderNumber: 103,
        orderStatus: OrderStatus.READY,
        paymentStatus: PaymentStatus.PAID,
      }),
      makeOrder({
        id: 'ord-4',
        orderNumber: 104,
        orderStatus: OrderStatus.SERVED,
        paymentStatus: PaymentStatus.PAID,
      }),
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: { staff: OWNER_STAFF, restaurant: BASE_RESTAURANT },
        });
      }
      if (url.includes('/api/orders')) {
        return mockJsonResponse({ success: true, data: initialOrders });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    renderAdminApp('/admin/dashboard');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Operations Overview' })).toBeInTheDocument();
    });

    const metricCard = (label: string) => {
      const matches = screen.getAllByText(label);
      const metricLabel = matches.find((node) => node.tagName === 'P') ?? matches[0];
      const el = metricLabel?.closest('div');
      if (!el) {
        throw new Error(`Metric card not found: ${label}`);
      }
      return el;
    };

    expect(within(metricCard('Active Orders')).getByText('3')).toBeInTheDocument();
    expect(within(metricCard('New Orders')).getByText('1')).toBeInTheDocument();
    expect(within(metricCard('Preparing')).getByText('1')).toBeInTheDocument();
    expect(within(metricCard('Ready to Serve')).getByText('1')).toBeInTheDocument();
    expect(within(metricCard('Completed (Served)')).getByText('1')).toBeInTheDocument();
    expect(within(metricCard('Pending Payments')).getByText('2')).toBeInTheDocument();

    act(() => {
      fakeSocket.trigger('connect');
      fakeSocket.trigger(SOCKET_EVENTS.NEW_ORDER, {
        event: SOCKET_EVENTS.NEW_ORDER,
        restaurantId: 'rest-bistro',
        orderId: 'ord-5',
        timestamp: new Date().toISOString(),
        order: makeOrder({
          id: 'ord-5',
          orderNumber: 105,
          orderStatus: OrderStatus.NEW,
          paymentStatus: PaymentStatus.PENDING,
          table: { id: 'table-2', tableNumber: '02' },
        }),
      });
    });

    await waitFor(() => {
      expect(within(metricCard('Active Orders')).getByText('4')).toBeInTheDocument();
      expect(within(metricCard('New Orders')).getByText('2')).toBeInTheDocument();
      expect(within(metricCard('Pending Payments')).getByText('3')).toBeInTheDocument();
    });
  });

  it('inspects orders, advances order preparation status, and cancels orders with confirmation', async () => {
    const fakeSocket = new FakeStaffSocket();
    vi.spyOn(socketClient, 'createStaffSocket').mockReturnValue(
      fakeSocket as unknown as ReturnType<typeof socketClient.createStaffSocket>,
    );

    let currentOrder = makeOrder({
      id: 'ord-a1',
      orderNumber: 201,
      orderStatus: OrderStatus.NEW,
      paymentStatus: PaymentStatus.PENDING,
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: { staff: OWNER_STAFF, restaurant: BASE_RESTAURANT },
        });
      }
      if (url.includes('/api/orders/ord-a1/status') && init?.method === 'PATCH') {
        const parsed = JSON.parse(init.body as string) as { orderStatus: OrderStatus };
        currentOrder = { ...currentOrder, orderStatus: parsed.orderStatus };
        return mockJsonResponse({ success: true, data: currentOrder });
      }
      if (url.includes('/api/orders/ord-a1/cancel') && init?.method === 'POST') {
        currentOrder = { ...currentOrder, orderStatus: OrderStatus.CANCELLED };
        return mockJsonResponse({ success: true, data: currentOrder });
      }
      if (url.includes('/api/orders')) {
        return mockJsonResponse({ success: true, data: [currentOrder] });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    renderAdminApp('/admin/orders');

    await waitFor(() => {
      expect(screen.getByText('#201')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Inspect/i }));
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Mark Accepted' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mark Preparing' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Order' }));

    const confirmButtons = screen.getAllByRole('button', { name: 'Cancel Order' });
    const confirmCancelButton = confirmButtons.at(-1);
    if (!confirmCancelButton) {
      throw new Error('Confirm Cancel Order button not found');
    }
    fireEvent.click(confirmCancelButton);

    await waitFor(() => {
      expect(screen.getByText('Cancelled')).toBeInTheDocument();
    });
  });

  it('supports menu category and item CRUD plus availability toggling', async () => {
    let categories: MenuCategoryDto[] = [
      {
        id: 'cat-1',
        restaurantId: 'rest-bistro',
        name: 'Starters',
        description: 'Appetizers',
        displayOrder: 1,
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    let items: MenuItemDto[] = [
      {
        id: 'item-1',
        restaurantId: 'rest-bistro',
        categoryId: 'cat-1',
        name: 'Paneer Tikka',
        description: 'Chargrilled cottage cheese',
        price: '280.00',
        imageUrl: null,
        isAvailable: true,
        isVegetarian: true,
        preparationTimeMinutes: 15,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: { staff: OWNER_STAFF, restaurant: BASE_RESTAURANT },
        });
      }
      if (url.includes('/api/menu/categories') && (!init?.method || init.method === 'GET')) {
        return mockJsonResponse({ success: true, data: categories });
      }
      if (url.includes('/api/menu/categories') && init?.method === 'POST') {
        const body = JSON.parse(init.body as string) as { name: string; description?: string };
        const created: MenuCategoryDto = {
          id: 'cat-2',
          restaurantId: 'rest-bistro',
          name: body.name,
          description: body.description ?? null,
          displayOrder: 2,
          isActive: true,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        };
        categories = [...categories, created];
        return mockJsonResponse({ success: true, data: created }, 201);
      }
      if (url.includes('/api/menu/items/item-1/availability') && init?.method === 'PATCH') {
        const body = JSON.parse(init.body as string) as { isAvailable: boolean };
        items = items.map((it) =>
          it.id === 'item-1' ? { ...it, isAvailable: body.isAvailable } : it,
        );
        return mockJsonResponse({ success: true, data: items[0] });
      }
      if (url.includes('/api/menu/items') && (!init?.method || init.method === 'GET')) {
        return mockJsonResponse({ success: true, data: items });
      }
      if (url.includes('/api/menu/items') && init?.method === 'POST') {
        const body = JSON.parse(init.body as string) as {
          categoryId: string;
          name: string;
          price: string;
        };
        const created: MenuItemDto = {
          id: 'item-2',
          restaurantId: 'rest-bistro',
          categoryId: body.categoryId,
          name: body.name,
          description: null,
          price: String(body.price),
          imageUrl: null,
          isAvailable: true,
          isVegetarian: true,
          preparationTimeMinutes: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        };
        items = [...items, created];
        return mockJsonResponse({ success: true, data: created }, 201);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    renderAdminApp('/admin/menu');

    await waitFor(() => {
      expect(screen.getByText('Paneer Tikka')).toBeInTheDocument();
    });

    // Add a new category
    fireEvent.click(screen.getByRole('button', { name: /Add Category/i }));
    fireEvent.change(screen.getByLabelText('Category Name'), { target: { value: 'Desserts' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Category' }));

    await waitFor(() => {
      expect(screen.getByText('Desserts')).toBeInTheDocument();
    });

    // Add a new item
    fireEvent.click(screen.getByRole('button', { name: /Add Menu Item/i }));
    fireEvent.change(screen.getByLabelText('Item Name'), { target: { value: 'Gulab Jamun' } });
    fireEvent.change(screen.getByLabelText(/Price/i), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Item' }));

    await waitFor(() => {
      expect(screen.getByText('Gulab Jamun')).toBeInTheDocument();
    });

    // Toggle Paneer Tikka availability to Unavailable
    const paneerRow = screen.getByText('Paneer Tikka').closest('tr');
    if (!paneerRow) {
      throw new Error('Paneer Tikka row not found');
    }
    fireEvent.click(within(paneerRow).getByRole('button', { name: 'Available' }));

    await waitFor(() => {
      expect(within(paneerRow).getByText('Unavailable')).toBeInTheDocument();
    });
  });

  it('creates tables, displays QR code modal, and regenerates table QR tokens', async () => {
    let tables: TableDto[] = [
      {
        id: 'table-1',
        restaurantId: 'rest-bistro',
        tableNumber: '01',
        qrToken: 'qr-token-initial-01',
        capacity: 4,
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: { staff: OWNER_STAFF, restaurant: BASE_RESTAURANT },
        });
      }
      if (url.includes('/api/tables/table-1/regenerate-qr') && init?.method === 'POST') {
        tables = tables.map((t) =>
          t.id === 'table-1' ? { ...t, qrToken: 'qr-token-rotated-99' } : t,
        );
        return mockJsonResponse({ success: true, data: tables[0] });
      }
      if (url.includes('/api/tables') && init?.method === 'POST') {
        const body = JSON.parse(init.body as string) as { tableNumber: string; capacity: number };
        const created: TableDto = {
          id: 'table-2',
          restaurantId: 'rest-bistro',
          tableNumber: body.tableNumber,
          qrToken: 'qr-token-new-02',
          capacity: body.capacity,
          isActive: true,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        };
        tables = [...tables, created];
        return mockJsonResponse({ success: true, data: created }, 201);
      }
      if (url.includes('/api/tables')) {
        return mockJsonResponse({ success: true, data: tables });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    renderAdminApp('/admin/tables');

    await waitFor(() => {
      expect(screen.getByText('Table 01')).toBeInTheDocument();
    });

    // Create a new table
    fireEvent.click(screen.getByRole('button', { name: /Add Table/i }));
    fireEvent.change(screen.getByLabelText('Table Number / Label'), { target: { value: '02' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Table' }));

    await waitFor(() => {
      expect(screen.getByText('Table 02')).toBeInTheDocument();
    });

    // Open View QR for Table 01 and regenerate token
    const viewQrButtons = screen.getAllByRole('button', { name: /View QR/i });
    const firstViewQrButton = viewQrButtons[0];
    if (!firstViewQrButton) {
      throw new Error('View QR button not found');
    }
    fireEvent.click(firstViewQrButton);

    await waitFor(() => {
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByAltText('QR Code for Table 01')).toBeInTheDocument();
      expect(within(dialog).getByText(/qr-token-initial-01/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Regenerate Token/i }));
    const confirmButtons = screen.getAllByRole('button', { name: 'Regenerate Token' });
    const confirmRegenerateButton = confirmButtons.at(-1);
    if (!confirmRegenerateButton) {
      throw new Error('Confirm Regenerate Token button not found');
    }
    fireEvent.click(confirmRegenerateButton);

    await waitFor(() => {
      const qrDialog = screen.getAllByRole('dialog')[0];
      if (!qrDialog) {
        throw new Error('QR dialog not found');
      }
      expect(within(qrDialog).getByText(/qr-token-rotated-99/i)).toBeInTheDocument();
    });
  });

  it('verifies pending payment independently of preparation status and prevents PAID on cancelled orders', async () => {
    const fakeSocket = new FakeStaffSocket();
    vi.spyOn(socketClient, 'createStaffSocket').mockReturnValue(
      fakeSocket as unknown as ReturnType<typeof socketClient.createStaffSocket>,
    );

    let orderOne = makeOrder({
      id: 'ord-p1',
      orderNumber: 301,
      orderStatus: OrderStatus.PREPARING,
      paymentStatus: PaymentStatus.PENDING,
      paymentMethod: PaymentMethod.UPI,
    });
    const orderTwo = makeOrder({
      id: 'ord-p2',
      orderNumber: 302,
      orderStatus: OrderStatus.CANCELLED,
      paymentStatus: PaymentStatus.PENDING,
      paymentMethod: PaymentMethod.PAY_AT_COUNTER,
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: { staff: OWNER_STAFF, restaurant: BASE_RESTAURANT },
        });
      }
      if (url.includes('/payment-audit')) {
        return mockJsonResponse({ success: true, data: [] });
      }
      if (url.includes('/api/orders/ord-p1/payment') && init?.method === 'PATCH') {
        const body = JSON.parse(init.body as string) as {
          status: PaymentStatus;
          transactionReference?: string | null;
          refundReference?: string | null;
          refundReason?: string | null;
        };
        const existingPayment = orderOne.payments[0];
        orderOne = {
          ...orderOne,
          paymentStatus: body.status,
          payments: existingPayment
            ? [
                {
                  ...existingPayment,
                  status: body.status,
                  ...(body.status === PaymentStatus.REFUNDED
                    ? {
                        refundReference: body.refundReference ?? null,
                        refundReason: body.refundReason ?? null,
                        refundedAt: new Date().toISOString(),
                      }
                    : {
                        transactionReference: body.transactionReference ?? null,
                        verifiedAt:
                          body.status === PaymentStatus.PAID ? new Date().toISOString() : null,
                      }),
                },
              ]
            : [],
        };
        return mockJsonResponse({ success: true, data: orderOne });
      }
      if (url.includes('/api/orders')) {
        return mockJsonResponse({ success: true, data: [orderOne, orderTwo] });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    renderAdminApp('/admin/payments');

    await waitFor(() => {
      expect(screen.getByText('#301')).toBeInTheDocument();
      expect(screen.getByText('#302')).toBeInTheDocument();
    });

    // Check cancelled unpaid order #302 disallows marking as Paid
    const row302 = screen.getByText('#302').closest('tr');
    if (!row302) {
      throw new Error('Row #302 not found');
    }
    fireEvent.click(within(row302).getByRole('button', { name: /Verify \/ Update/i }));

    await waitFor(() => {
      expect(screen.getByText(/Update Payment — Order #302/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Paid' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    // Verify payment for PREPARING order #301
    const row301 = screen.getByText('#301').closest('tr');
    if (!row301) {
      throw new Error('Row #301 not found');
    }
    fireEvent.click(within(row301).getByRole('button', { name: /Verify \/ Update/i }));

    await waitFor(() => {
      expect(screen.getByText(/Update Payment — Order #301/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Paid' }));
    fireEvent.change(screen.getByLabelText(/Transaction \/ Receipt Reference/i), {
      target: { value: 'UTR-987654321' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Payment Status' }));

    await waitFor(() => {
      expect(screen.getByText(/Order #301 payment updated/i)).toBeInTheDocument();
    });

    // Switch to Verified & Refunded tab and verify manual refund UI preserves verification ref and displays disclaimer
    fireEvent.click(screen.getByRole('button', { name: 'Verified & Refunded' }));
    const verifiedRow = screen.getByText('#301').closest('tr');
    if (!verifiedRow) {
      throw new Error('Verified row #301 not found');
    }
    fireEvent.click(within(verifiedRow).getByRole('button', { name: /Verify \/ Update/i }));

    await waitFor(() => {
      expect(screen.getByText(/Manual Refund Record Only:/i)).toBeInTheDocument();
      expect(screen.getByText(/Ref: UTR-987654321/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Refund Reference/i), {
      target: { value: 'REFUND-UTR-11' },
    });
    fireEvent.change(screen.getByLabelText(/Refund Reason/i), {
      target: { value: 'Customer requested cancellation' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Record Manual Refund' }));

    await waitFor(() => {
      expect(screen.getByText(/Status set to Refunded/i)).toBeInTheDocument();
    });
  });

  it('hides manual refund actions from WAITER role in PaymentVerifyModal', async () => {
    const fakeSocket = new FakeStaffSocket();
    vi.spyOn(socketClient, 'createStaffSocket').mockReturnValue(
      fakeSocket as unknown as ReturnType<typeof socketClient.createStaffSocket>,
    );

    const paidOrder = makeOrder({
      id: 'ord-waiter-pay',
      orderNumber: 399,
      orderStatus: OrderStatus.READY,
      paymentStatus: PaymentStatus.PAID,
      paymentMethod: PaymentMethod.CASH_AT_TABLE,
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: {
            staff: { ...OWNER_STAFF, id: 'waiter-1', name: 'Karan Singh', role: StaffRole.WAITER },
            restaurant: BASE_RESTAURANT,
          },
        });
      }
      if (url.includes('/payment-audit')) {
        return mockJsonResponse({ success: true, data: [] });
      }
      if (url.includes('/api/orders')) {
        return mockJsonResponse({ success: true, data: [paidOrder] });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    renderAdminApp('/admin/payments');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Verified & Refunded' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Verified & Refunded' }));
    const row = screen.getByText('#399').closest('tr');
    if (!row) {
      throw new Error('Paid row #399 not found');
    }
    fireEvent.click(within(row).getByRole('button', { name: /Verify \/ Update/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Recording refunds requires an Owner or Admin account/i),
      ).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Refunded' })).not.toBeInTheDocument();
  });

  it('loads and saves restaurant profile and payment/tax settings, and renders honest staff API notice', async () => {
    let restaurant = { ...BASE_RESTAURANT };
    let settings = { ...BASE_SETTINGS };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: { staff: OWNER_STAFF, restaurant },
        });
      }
      if (url.includes('/api/restaurant/settings') && init?.method === 'PATCH') {
        const body = JSON.parse(init.body as string) as Partial<RestaurantSettingsDto>;
        settings = { ...settings, ...body };
        return mockJsonResponse({ success: true, data: settings });
      }
      if (url.includes('/api/restaurant') && init?.method === 'PATCH') {
        const body = JSON.parse(init.body as string) as Partial<RestaurantDto>;
        restaurant = { ...restaurant, ...body };
        return mockJsonResponse({
          success: true,
          data: { restaurant, settings },
        });
      }
      if (url.includes('/api/restaurant')) {
        return mockJsonResponse({
          success: true,
          data: { restaurant, settings },
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    renderAdminApp('/admin/settings');

    await waitFor(() => {
      expect(screen.getByLabelText('Restaurant Name')).toHaveValue('Bistro Gusto');
      expect(screen.getByLabelText('UPI ID')).toHaveValue('bistrogusto@upi');
    });

    fireEvent.change(screen.getByLabelText('Restaurant Name'), {
      target: { value: 'Bistro Gusto Flagship' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));

    await waitFor(() => {
      expect(screen.getByText('Restaurant profile updated')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Tax Percentage (%)'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Payment & Tax Settings' }));

    await waitFor(() => {
      expect(screen.getByText('Payment & tax settings saved')).toBeInTheDocument();
    });

    // Navigate to Staff Management via sidebar link and verify honest backend capability notice
    fireEvent.click(screen.getByRole('link', { name: 'Staff' }));

    await waitFor(() => {
      const mainRegion = screen.getByRole('main');
      expect(
        within(mainRegion).getByRole('heading', { name: 'Staff Management' }),
      ).toBeInTheDocument();
      expect(
        within(mainRegion).getByText('Staff CRUD Backend API Not Yet Implemented'),
      ).toBeInTheDocument();
      expect(within(mainRegion).getByText('Aarav Mehta')).toBeInTheDocument();
    });
  });
});
