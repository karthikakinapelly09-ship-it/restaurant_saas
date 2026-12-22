import { StaffRole } from '@restaurant-saas/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../App';
import { ToastContainer } from '../../components/ui/ToastContainer';
import { AuthProvider } from '../../contexts/AuthContext';
import { CustomerQrProvider } from '../../contexts/CustomerQrContext';
import { ToastProvider } from '../../contexts/ToastContext';
import * as socketClient from '../../services/socketClient';
import { saveCustomerOrderSession, setStaffAccessToken } from '../../utils/storage';

function renderWithProviders(initialEntry: string) {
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

describe('Milestone 3.1 — Shared Frontend Foundation, Routing & Auth Guards', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated staff to /admin/login and /kitchen/login', async () => {
    renderWithProviders('/admin/dashboard');
    await waitFor(() => {
      expect(screen.getByText('Restaurant Admin')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /sign in to admin/i })).toBeInTheDocument();
    });

    renderWithProviders('/kitchen/orders');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /open kitchen display/i })).toBeInTheDocument();
    });
  });

  it('logs in OWNER via /admin/login, stores JWT in sessionStorage (not localStorage), and loads tenant dashboard', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/login')) {
        return mockJsonResponse({
          success: true,
          data: {
            accessToken: 'jwt-owner-token',
            expiresIn: '12h',
            staff: {
              id: 'staff-1',
              restaurantId: 'rest-bistro',
              name: 'Aarav Mehta',
              email: 'owner@bistrogusto.example.com',
              role: StaffRole.OWNER,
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
      if (url.includes('/api/orders')) {
        return mockJsonResponse({ success: true, data: [] });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    renderWithProviders('/admin/login');

    fireEvent.change(screen.getByLabelText(/^email$/i), {
      target: { value: 'owner@bistrogusto.example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'DevPassword123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in to admin/i }));

    await waitFor(() => {
      expect(screen.getByText('Bistro Gusto')).toBeInTheDocument();
      expect(screen.getByText('Aarav Mehta')).toBeInTheDocument();
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/auth/login'),
      expect.objectContaining({ method: 'POST' }),
    );
    expect(window.sessionStorage.getItem('tableflow_staff_access_token')).toBe('jwt-owner-token');
    expect(window.localStorage.length).toBe(0);
  });

  it('enforces role-based route protection for KITCHEN and WAITER roles', async () => {
    setStaffAccessToken('jwt-kitchen-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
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
      }),
    );

    renderWithProviders('/admin/dashboard');

    await waitFor(() => {
      expect(screen.getByText('Access Restricted')).toBeInTheDocument();
    });

    // WAITER can access /admin/orders, not /admin/menu
    window.sessionStorage.clear();
    setStaffAccessToken('jwt-waiter-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        success: true,
        data: {
          staff: {
            id: 'staff-w',
            restaurantId: 'rest-bistro',
            name: 'Karan Singh',
            email: 'waiter@bistrogusto.example.com',
            role: StaffRole.WAITER,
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
      }),
    );

    renderWithProviders('/admin/menu');
    await waitFor(() => {
      expect(screen.getByText('Access Restricted')).toBeInTheDocument();
    });
  });

  it('clears expired staff JWT and redirects to login when /api/auth/me returns 401', async () => {
    setStaffAccessToken('expired-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse(
        {
          success: false,
          error: { code: 'TOKEN_EXPIRED', message: 'Authentication token has expired' },
        },
        401,
      ),
    );

    renderWithProviders('/kitchen/orders');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /open kitchen display/i })).toBeInTheDocument();
    });
    expect(window.sessionStorage.getItem('tableflow_staff_access_token')).toBeNull();
  });

  it('loads dynamic restaurant context from QR token and handles invalid QR errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        success: true,
        data: {
          restaurant: {
            id: 'rest-spice',
            name: 'Spice Villa',
            slug: 'spice-villa',
            description: 'Regional Indian dining room',
            logoUrl: null,
            address: null,
            phone: null,
            currency: 'INR',
          },
          table: {
            id: 'table-1',
            tableNumber: '03',
            capacity: 6,
          },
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
          categories: [],
        },
      }),
    );

    renderWithProviders('/menu/valid-qr-token-123456');

    await waitFor(() => {
      expect(screen.getAllByText('Spice Villa').length).toBeGreaterThan(0);
      expect(screen.getByText('Table 03')).toBeInTheDocument();
      expect(screen.getByText('Menu is currently empty')).toBeInTheDocument();
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse(
        {
          success: false,
          error: { code: 'QR_TOKEN_NOT_FOUND', message: 'Table QR code is invalid or inactive' },
        },
        404,
      ),
    );

    renderWithProviders('/menu/bad-qr-token-123456');

    await waitFor(() => {
      expect(screen.getByText('Unable to open table menu')).toBeInTheDocument();
      expect(screen.getByText('Table QR code is invalid or inactive')).toBeInTheDocument();
    });
  });

  it('protects /order/:orderId by reading ephemeral customerOrderToken from sessionStorage rather than URL', async () => {
    renderWithProviders('/order/11111111-1111-1111-1111-111111111111');
    await waitFor(() => {
      expect(screen.getByText('Order tracking unavailable on this device')).toBeInTheDocument();
    });

    cleanup();

    vi.spyOn(socketClient, 'createCustomerOrderSocket').mockReturnValue({
      on: vi.fn(),
      off: vi.fn(),
      emit: vi.fn(),
      disconnect: vi.fn(),
    } as unknown as ReturnType<typeof socketClient.createCustomerOrderSocket>);

    saveCustomerOrderSession(
      '11111111-1111-1111-1111-111111111111',
      'qr-token-1234567890',
      'ephemeral-jwt-token',
    );
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/orders/')) {
        return mockJsonResponse({
          success: true,
          data: {
            id: '11111111-1111-1111-1111-111111111111',
            restaurantId: 'rest-bistro',
            tableId: 'table-1',
            orderNumber: 42,
            orderStatus: 'NEW',
            paymentStatus: 'PENDING',
            paymentMethod: 'PAY_AT_COUNTER',
            subtotal: '100.00',
            taxAmount: '5.00',
            serviceCharge: '0.00',
            discountAmount: '0.00',
            totalAmount: '105.00',
            idempotencyKey: 'idem-1',
            specialInstructions: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            table: { id: 'table-1', tableNumber: '01' },
            items: [],
            payments: [],
          },
        });
      }
      return mockJsonResponse(
        { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } },
        404,
      );
    });

    renderWithProviders('/order/11111111-1111-1111-1111-111111111111');
    await waitFor(() => {
      expect(screen.getByText('Order #42')).toBeInTheDocument();
    });
  });
});
