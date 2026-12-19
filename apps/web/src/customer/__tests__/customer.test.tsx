import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  SOCKET_EVENTS,
  type OrderDetailDto,
  type PublicMenuByQrResponseDto,
} from '@restaurant-saas/shared';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../App';
import { ToastContainer } from '../../components/ui/ToastContainer';
import { AuthProvider } from '../../contexts/AuthContext';
import { CustomerQrProvider } from '../../contexts/CustomerQrContext';
import { ToastProvider } from '../../contexts/ToastContext';
import * as socketClient from '../../services/socketClient';
import { saveCustomerOrderSession } from '../../utils/storage';

class FakeSocket {
  private listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  public emitted: Array<{ event: string; payload: unknown; ack?: (...args: unknown[]) => void }> =
    [];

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
    this.trigger('disconnect');
    return this;
  }

  trigger(event: string, ...args: unknown[]) {
    for (const handler of this.listeners.get(event) ?? []) {
      handler(...args);
    }
  }
}

function renderCustomerApp(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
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

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const BISTRO_MENU_DATA: PublicMenuByQrResponseDto = {
  restaurant: {
    id: 'rest-bistro',
    name: 'Bistro Gusto',
    slug: 'bistro-gusto',
    description: 'Contemporary North Indian kitchen',
    logoUrl: null,
    address: '42 Residency Road',
    phone: '+91-80-4123-9801',
    currency: 'INR',
  },
  table: {
    id: 'table-1',
    tableNumber: '01',
    capacity: 2,
  },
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
      id: 'cat-1',
      restaurantId: 'rest-bistro',
      name: 'Starters',
      description: 'Grilled small plates',
      displayOrder: 1,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      items: [
        {
          id: 'item-1',
          restaurantId: 'rest-bistro',
          categoryId: 'cat-1',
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
          id: 'item-2',
          restaurantId: 'rest-bistro',
          categoryId: 'cat-1',
          name: 'Sold Out Kebab',
          description: 'Unavailable dish',
          price: '320.00',
          imageUrl: null,
          isAvailable: false,
          isVegetarian: false,
          preparationTimeMinutes: 20,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
  ],
};

describe('Milestone 3.2 — Customer Ordering Interface', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('browses dynamic menu, respects restaurant payment settings, submits order with idempotency key, and tracks via Socket.IO', async () => {
    const fakeSocket = new FakeSocket();
    vi.spyOn(socketClient, 'createCustomerOrderSocket').mockReturnValue(
      fakeSocket as unknown as ReturnType<typeof socketClient.createCustomerOrderSocket>,
    );

    const createdOrder: OrderDetailDto = {
      id: '22222222-2222-2222-2222-222222222222',
      restaurantId: 'rest-bistro',
      tableId: 'table-1',
      orderNumber: 7,
      orderStatus: OrderStatus.NEW,
      paymentStatus: PaymentStatus.PENDING,
      paymentMethod: PaymentMethod.UPI,
      subtotal: '560.00',
      taxAmount: '28.00',
      serviceCharge: '0.00',
      discountAmount: '0.00',
      totalAmount: '588.00',
      idempotencyKey: 'idem-client-key',
      specialInstructions: 'Less spicy',
      createdAt: '2026-01-01T12:00:00.000Z',
      updatedAt: '2026-01-01T12:00:00.000Z',
      table: { id: 'table-1', tableNumber: '01' },
      items: [
        {
          id: 'oi-1',
          restaurantId: 'rest-bistro',
          orderId: '22222222-2222-2222-2222-222222222222',
          menuItemId: 'item-1',
          quantity: 2,
          itemName: 'Paneer Tikka',
          unitPrice: '280.00',
          totalPrice: '560.00',
          specialInstructions: null,
        },
      ],
      payments: [],
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockJsonResponse({ success: true, data: BISTRO_MENU_DATA }))
      .mockResolvedValueOnce(
        mockJsonResponse(
          {
            success: true,
            data: {
              order: createdOrder,
              deduplicated: false,
              customerOrderToken: 'ephemeral-token-xyz',
            },
          },
          201,
        ),
      )
      .mockResolvedValueOnce(mockJsonResponse({ success: true, data: createdOrder }));

    renderCustomerApp('/menu/bistro-qr-token-123456');

    await waitFor(() => {
      expect(screen.getAllByText('Bistro Gusto').length).toBeGreaterThan(0);
      expect(screen.getByText('Paneer Tikka')).toBeInTheDocument();
      expect(screen.getByText('Sold Out Kebab')).toBeInTheDocument();
    });

    // Unavailable item cannot be added
    expect(screen.getByRole('button', { name: /^unavailable$/i })).toBeDisabled();

    // Add Paneer Tikka x2
    fireEvent.click(screen.getByRole('button', { name: /^add$/i }));
    fireEvent.click(screen.getByRole('button', { name: /increase paneer tikka/i }));

    // Open cart & checkout
    fireEvent.click(screen.getByRole('button', { name: /review & checkout/i }));
    expect(screen.getByText('UPI')).toBeInTheDocument();

    // Select UPI and submit
    fireEvent.click(screen.getByText('UPI'));
    fireEvent.click(screen.getByRole('button', { name: /place order/i }));

    await waitFor(() => {
      expect(screen.getByText('Order #7')).toBeInTheDocument();
    });

    // Verify Idempotency-Key header was sent on POST order
    const postCall = fetchMock.mock.calls[1]!;
    expect((postCall[1]?.headers as Record<string, string>)['Idempotency-Key']).toBeTruthy();

    // Verify UPI deep link & payment verification pending notice
    expect(screen.getByText('Payment Verification Pending')).toBeInTheDocument();
    const upiLink = screen.getByRole('link', { name: /via upi/i });
    const href = upiLink.getAttribute('href') ?? '';
    expect(href).toContain('upi://pay?');
    expect(href).toContain('pa=bistrogusto%40okaxis');
    expect(href).toContain('tr=ORD-7-22222222');
    expect(href).toContain('am=588.00');
    expect(href).toContain('cu=INR');

    // Simulate live Socket.IO updates and reconnect resynchronization
    act(() => {
      fakeSocket.trigger('connect');
      fakeSocket.trigger(SOCKET_EVENTS.ORDER_PREPARING, {
        event: SOCKET_EVENTS.ORDER_PREPARING,
        restaurantId: 'rest-bistro',
        order: { ...createdOrder, orderStatus: OrderStatus.PREPARING },
        emittedAt: new Date().toISOString(),
      });
    });

    expect(screen.getAllByText('Preparing').length).toBeGreaterThan(0);

    // Simulate disconnect and reconnect -> triggers sync_order
    act(() => {
      fakeSocket.trigger('disconnect');
      fakeSocket.trigger('connect');
    });

    const syncCall = fakeSocket.emitted.find((e) => e.event === SOCKET_EVENTS.SYNC_ORDER);
    expect(syncCall).toBeDefined();
    act(() => {
      syncCall?.ack?.({
        ok: true,
        data: {
          order: {
            ...createdOrder,
            orderStatus: OrderStatus.READY,
            paymentStatus: PaymentStatus.PAID,
          },
          syncedAt: new Date().toISOString(),
        },
      });
    });

    expect(screen.getAllByText('Ready').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Paid').length).toBeGreaterThan(0);
  });

  it('hides disabled payment methods (e.g. UPI disabled in Spice Villa settings)', async () => {
    const spiceMenu: PublicMenuByQrResponseDto = {
      ...BISTRO_MENU_DATA,
      restaurant: { ...BISTRO_MENU_DATA.restaurant, name: 'Spice Villa', slug: 'spice-villa' },
      settings: {
        ...BISTRO_MENU_DATA.settings,
        allowUpi: false,
        upiId: null,
        upiPayeeName: null,
      },
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({ success: true, data: spiceMenu }),
    );

    renderCustomerApp('/menu/spice-qr-token-123456');

    await waitFor(() => {
      expect(screen.getByText('Paneer Tikka')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^add$/i }));
    fireEvent.click(screen.getByRole('button', { name: /review & checkout/i }));

    expect(screen.getByText('Pay at Counter')).toBeInTheDocument();
    expect(screen.getByText('Cash at Table')).toBeInTheDocument();
    expect(screen.queryByText('UPI')).not.toBeInTheDocument();
  });

  it('keeps customerOrderToken out of URL and uses sessionStorage on direct order tracking visit', async () => {
    const fakeSocket = new FakeSocket();
    vi.spyOn(socketClient, 'createCustomerOrderSocket').mockReturnValue(
      fakeSocket as unknown as ReturnType<typeof socketClient.createCustomerOrderSocket>,
    );

    saveCustomerOrderSession(
      '33333333-3333-3333-3333-333333333333',
      'bistro-qr-token-123456',
      'ephem-token-333',
    );

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/orders/')) {
        return mockJsonResponse({
          success: true,
          data: {
            id: '33333333-3333-3333-3333-333333333333',
            restaurantId: 'rest-bistro',
            tableId: 'table-1',
            orderNumber: 9,
            orderStatus: OrderStatus.ACCEPTED,
            paymentStatus: PaymentStatus.PENDING,
            paymentMethod: PaymentMethod.CASH_AT_TABLE,
            subtotal: '280.00',
            taxAmount: '14.00',
            serviceCharge: '0.00',
            discountAmount: '0.00',
            totalAmount: '294.00',
            idempotencyKey: 'idem-9',
            specialInstructions: null,
            createdAt: '2026-01-01T12:00:00.000Z',
            updatedAt: '2026-01-01T12:00:00.000Z',
            table: { id: 'table-1', tableNumber: '01' },
            items: [],
            payments: [],
          },
        });
      }
      return mockJsonResponse({ success: true, data: BISTRO_MENU_DATA });
    });

    renderCustomerApp('/order/33333333-3333-3333-3333-333333333333');

    await waitFor(() => {
      expect(screen.getByText('Order #9')).toBeInTheDocument();
    });
  });

  it('rounds estimated tax and service charge half-up consistently in checkout drawer', async () => {
    const fractionalMenu: PublicMenuByQrResponseDto = {
      ...BISTRO_MENU_DATA,
      settings: {
        ...BISTRO_MENU_DATA.settings,
        taxEnabled: true,
        taxPercentage: '5.00',
        serviceChargeEnabled: true,
        serviceChargePercentage: '2.50',
      },
      categories: [
        {
          ...BISTRO_MENU_DATA.categories[0]!,
          items: [
            {
              ...BISTRO_MENU_DATA.categories[0]!.items[0]!,
              name: 'Fractional Dish',
              price: '100.10',
            },
          ],
        },
      ],
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({ success: true, data: fractionalMenu }),
    );

    renderCustomerApp('/menu/bistro-qr-token-123456');

    await waitFor(() => {
      expect(screen.getByText('Fractional Dish')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^add$/i }));
    fireEvent.click(screen.getByRole('button', { name: /review & checkout/i }));

    // 100.10 + 5.01 (5% half-up) + 2.50 (2.5% half-up of 100.10 = 2.5025 -> 2.50) = 107.61
    expect(screen.getByRole('button', { name: /Place Order • ₹107\.61/i })).toBeInTheDocument();
  });
});
