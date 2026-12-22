import {
  type MenuCategoryDto,
  type MenuItemDto,
  type PublicMenuByQrResponseDto,
  type RestaurantDto,
  StaffRole,
  type StaffDto,
} from '@restaurant-saas/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { ToastContainer } from '../components/ui/ToastContainer';
import { AuthProvider } from '../contexts/AuthContext';
import { CustomerQrProvider } from '../contexts/CustomerQrContext';
import { ToastProvider } from '../contexts/ToastContext';
import * as socketClient from '../services/socketClient';
import { setStaffAccessToken } from '../utils/storage';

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

describe('Menu Item Images — Customer Menu Fallback & Admin Menu Editing', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('displays dynamic menu images on Customer Menu and falls back gracefully on missing or broken images', async () => {
    vi.spyOn(socketClient, 'createCustomerTableSocket').mockReturnValue({
      on: vi.fn(),
      off: vi.fn(),
      emit: vi.fn(),
      disconnect: vi.fn(),
    } as unknown as ReturnType<typeof socketClient.createCustomerTableSocket>);

    const menuData: PublicMenuByQrResponseDto = {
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
      table: { id: 't-1', tableNumber: '01', capacity: 2 },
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
          id: 'cat-1',
          restaurantId: BISTRO_RESTAURANT.id,
          name: 'Starters & Drinks',
          description: null,
          displayOrder: 1,
          isActive: true,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          items: [
            {
              id: 'item-1',
              restaurantId: BISTRO_RESTAURANT.id,
              categoryId: 'cat-1',
              name: 'Paneer Tikka',
              description: 'Charcoal roasted paneer',
              price: '280.00',
              imageUrl: '/images/menu/bistro-gusto/paneer-tikka.webp',
              isAvailable: true,
              isVegetarian: true,
              preparationTimeMinutes: 15,
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
            {
              id: 'item-2',
              restaurantId: BISTRO_RESTAURANT.id,
              categoryId: 'cat-1',
              name: 'Old Monk',
              description: null,
              price: '1499.00',
              imageUrl: null,
              isAvailable: true,
              isVegetarian: true,
              preparationTimeMinutes: null,
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        },
      ],
      activeWaiterRequest: null,
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({ success: true, data: menuData }),
    );

    renderApp('/menu/bistro-gusto/qr-test-token-123456');

    await waitFor(() => {
      const paneerImg = screen.getByAltText('Paneer Tikka') as HTMLImageElement;
      expect(paneerImg).toHaveAttribute('src', '/images/menu/bistro-gusto/paneer-tikka.webp');
      expect(paneerImg).toHaveAttribute('loading', 'lazy');
      expect(screen.getByRole('img', { name: 'Old Monk placeholder' })).toBeInTheDocument();
    });

    // Simulate broken image load -> switches smoothly to fallback placeholder
    fireEvent.error(screen.getByAltText('Paneer Tikka'));
    await waitFor(() => {
      expect(screen.getByRole('img', { name: 'Paneer Tikka placeholder' })).toBeInTheDocument();
    });
  });

  it('displays thumbnails in Admin Menu and preserves existing imageUrl when editing price', async () => {
    vi.spyOn(socketClient, 'createStaffSocket').mockReturnValue({
      on: vi.fn(),
      off: vi.fn(),
      emit: vi.fn(),
      disconnect: vi.fn(),
    } as unknown as ReturnType<typeof socketClient.createStaffSocket>);

    const cat: MenuCategoryDto = {
      id: 'cat-1',
      restaurantId: BISTRO_RESTAURANT.id,
      name: 'Starters',
      description: null,
      displayOrder: 1,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    let currentItem: MenuItemDto = {
      id: 'item-1',
      restaurantId: BISTRO_RESTAURANT.id,
      categoryId: 'cat-1',
      name: 'Paneer Tikka',
      description: 'Tandoori paneer',
      price: '280.00',
      imageUrl: '/images/menu/bistro-gusto/paneer-tikka.webp',
      isAvailable: true,
      isVegetarian: true,
      preparationTimeMinutes: 15,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    let capturedPatchBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return mockJsonResponse({
          success: true,
          data: { staff: ADMIN_STAFF, restaurant: BISTRO_RESTAURANT },
        });
      }
      if (url.includes('/api/menu/categories')) {
        return mockJsonResponse({ success: true, data: [cat] });
      }
      if (url.includes('/api/menu/items/item-1') && init?.method === 'PATCH') {
        capturedPatchBody = JSON.parse(init.body as string) as Record<string, unknown>;
        currentItem = {
          ...currentItem,
          price: Number(capturedPatchBody.price).toFixed(2),
          imageUrl: capturedPatchBody.imageUrl as string | null,
        };
        return mockJsonResponse({ success: true, data: currentItem });
      }
      if (url.includes('/api/menu/items')) {
        return mockJsonResponse({ success: true, data: [currentItem] });
      }
      if (url.includes('/api/waiter-requests')) {
        return mockJsonResponse({ success: true, data: [] });
      }
      return mockJsonResponse(
        { success: false, error: { code: 'NOT_FOUND', message: '404' } },
        404,
      );
    });

    setStaffAccessToken('jwt-admin');
    renderApp('/admin/menu');

    await waitFor(() => {
      const thumb = screen.getByAltText('Paneer Tikka') as HTMLImageElement;
      expect(thumb).toHaveAttribute('src', '/images/menu/bistro-gusto/paneer-tikka.webp');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    await waitFor(() => {
      expect(screen.getByLabelText('Image URL (optional)')).toHaveValue(
        '/images/menu/bistro-gusto/paneer-tikka.webp',
      );
    });

    // Update price without touching imageUrl input -> imageUrl is preserved
    fireEvent.change(screen.getByLabelText(/price \(inr\)/i), {
      target: { value: '295' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Item' }));

    await waitFor(() => {
      expect(capturedPatchBody).not.toBeNull();
      expect(capturedPatchBody?.imageUrl).toBe('/images/menu/bistro-gusto/paneer-tikka.webp');
      expect(capturedPatchBody?.price).toBe(295);
    });
  });
});
