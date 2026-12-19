import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  SOCKET_EVENTS,
  StaffRole,
  type OrderDetailDto,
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
import { setStaffAccessToken } from '../../utils/storage';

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

function renderKitchenApp() {
  return render(
    <MemoryRouter initialEntries={['/kitchen/orders']}>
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

const SAMPLE_ORDER: OrderDetailDto = {
  id: 'ord-k-1',
  restaurantId: 'rest-bistro',
  tableId: 'table-1',
  orderNumber: 12,
  orderStatus: OrderStatus.NEW,
  paymentStatus: PaymentStatus.PENDING,
  paymentMethod: PaymentMethod.PAY_AT_COUNTER,
  subtotal: '280.00',
  taxAmount: '14.00',
  serviceCharge: '0.00',
  discountAmount: '0.00',
  totalAmount: '294.00',
  idempotencyKey: 'idem-k-1',
  specialInstructions: 'Serve starters first',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  table: { id: 'table-1', tableNumber: '01' },
  items: [
    {
      id: 'oi-k-1',
      restaurantId: 'rest-bistro',
      orderId: 'ord-k-1',
      menuItemId: 'item-1',
      quantity: 2,
      itemName: 'Paneer Tikka',
      unitPrice: '280.00',
      totalPrice: '560.00',
      specialInstructions: 'Extra charred',
    },
  ],
  payments: [],
};

describe('Milestone 3.3 — Kitchen Display System (KDS)', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
    setStaffAccessToken('jwt-kitchen-token');
  });

  it('displays kitchen order cards, advances allowed preparation states, and handles Socket.IO events & reconnect sync', async () => {
    const fakeSocket = new FakeStaffSocket();
    vi.spyOn(socketClient, 'createStaffSocket').mockReturnValue(
      fakeSocket as unknown as ReturnType<typeof socketClient.createStaffSocket>,
    );

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: {
            staff: {
              id: 'staff-k',
              restaurantId: 'rest-bistro',
              name: 'Rohan Verma',
              email: 'kitchen@bistrogusto.example.com',
              role: StaffRole.KITCHEN,
              isActive: true,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            restaurant: {
              id: 'rest-bistro',
              name: 'Bistro Gusto',
              slug: 'bistro-gusto',
              currency: 'INR',
              isActive: true,
            },
          },
        });
      }

      if (url.includes('/api/orders/ord-k-1/status') && init?.method === 'PATCH') {
        const parsed = JSON.parse(init.body as string) as { orderStatus: OrderStatus };
        return mockJsonResponse({
          success: true,
          data: { ...SAMPLE_ORDER, orderStatus: parsed.orderStatus },
        });
      }

      if (url.includes('/api/orders')) {
        return mockJsonResponse({
          success: true,
          data: [SAMPLE_ORDER],
        });
      }

      return mockJsonResponse(
        { success: false, error: { code: 'NOT_FOUND', message: '404' } },
        404,
      );
    });

    renderKitchenApp();

    await waitFor(() => {
      expect(screen.getByText('#12')).toBeInTheDocument();
      expect(screen.getByText('Table 01')).toBeInTheDocument();
      expect(screen.getByText('Paneer Tikka')).toBeInTheDocument();
      expect(screen.getByText('Note: Extra charred')).toBeInTheDocument();
      expect(screen.getByText(/Serve starters first/i)).toBeInTheDocument();
    });

    // Advance NEW -> ACCEPTED -> PREPARING -> READY
    fireEvent.click(screen.getByRole('button', { name: 'Accept Order' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Start Preparing' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Start Preparing' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mark Ready' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Mark Ready' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mark Served' })).toBeInTheDocument();
    });

    // Incoming Socket.IO new_order event adds #13 instantly
    const incomingOrder: OrderDetailDto = {
      ...SAMPLE_ORDER,
      id: 'ord-k-2',
      orderNumber: 13,
      orderStatus: OrderStatus.NEW,
      table: { id: 'table-2', tableNumber: '04' },
    };

    act(() => {
      fakeSocket.trigger('connect');
      fakeSocket.trigger(SOCKET_EVENTS.NEW_ORDER, {
        event: SOCKET_EVENTS.NEW_ORDER,
        restaurantId: 'rest-bistro',
        order: incomingOrder,
        emittedAt: new Date().toISOString(),
      });
    });

    expect(screen.getByText('#13')).toBeInTheDocument();
    expect(screen.getByText('Table 04')).toBeInTheDocument();
    expect(screen.getByText('Live')).toBeInTheDocument();

    // Order cancellation via Socket.IO removes #13 from Active Queue and places in History
    act(() => {
      fakeSocket.trigger(SOCKET_EVENTS.ORDER_CANCELLED, {
        event: SOCKET_EVENTS.ORDER_CANCELLED,
        restaurantId: 'rest-bistro',
        order: { ...incomingOrder, orderStatus: OrderStatus.CANCELLED },
        emittedAt: new Date().toISOString(),
      });
    });

    expect(screen.queryByText('#13')).not.toBeInTheDocument();

    // Disconnect & reconnect triggers sync_orders
    act(() => {
      fakeSocket.trigger('disconnect');
    });
    expect(screen.getByText('Reconnecting...')).toBeInTheDocument();

    act(() => {
      fakeSocket.trigger('connect');
    });

    const syncCall = fakeSocket.emitted.find((e) => e.event === SOCKET_EVENTS.SYNC_ORDERS);
    expect(syncCall).toBeDefined();

    const syncedOrder: OrderDetailDto = {
      ...SAMPLE_ORDER,
      id: 'ord-k-3',
      orderNumber: 14,
      orderStatus: OrderStatus.ACCEPTED,
      table: { id: 'table-3', tableNumber: '05' },
    };

    act(() => {
      syncCall?.ack?.({
        ok: true,
        data: { orders: [syncedOrder], syncedAt: new Date().toISOString() },
      });
    });

    expect(screen.getByText('#14')).toBeInTheDocument();
    expect(screen.getByText('Table 05')).toBeInTheDocument();
  });
});
