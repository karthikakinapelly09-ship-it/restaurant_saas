import { type PublicMenuByQrResponseDto, WaiterRequestStatus } from '@restaurant-saas/shared';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/appError.js';
import {
  toMenuCategoryDto,
  toMenuItemDto,
  toWaiterRequestDto,
  type WaiterRequestWithRelations,
} from '../../utils/mappers.js';
import { WAITER_REQUEST_INCLUDE } from '../waiterRequests/waiterRequests.service.js';

export async function getPublicMenuByQrToken(
  qrToken: string,
  expectedRestaurantSlug?: string,
): Promise<PublicMenuByQrResponseDto> {
  const table = await prisma.table.findUnique({
    where: { qrToken },
    include: {
      restaurant: {
        include: {
          settings: true,
        },
      },
    },
  });

  if (!table || !table.isActive || !table.restaurant.isActive) {
    throw new AppError('Table QR code is invalid or inactive', 404, 'QR_TOKEN_NOT_FOUND');
  }

  if (expectedRestaurantSlug && table.restaurant.slug !== expectedRestaurantSlug) {
    throw new AppError(
      'Table QR code does not belong to this restaurant',
      404,
      'QR_TOKEN_NOT_FOUND',
    );
  }

  const categories = await prisma.menuCategory.findMany({
    where: {
      restaurantId: table.restaurantId,
      isActive: true,
    },
    include: {
      items: {
        where: {
          restaurantId: table.restaurantId,
          isAvailable: true,
        },
        orderBy: [{ name: 'asc' }],
      },
    },
    orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
  });

  const settings = table.restaurant.settings;
  const allowUpi = settings?.allowUpi ?? false;

  const activeWaiterRequest = await prisma.waiterRequest.findFirst({
    where: {
      restaurantId: table.restaurantId,
      tableId: table.id,
      status: { in: [WaiterRequestStatus.PENDING, WaiterRequestStatus.ACKNOWLEDGED] },
    },
    include: WAITER_REQUEST_INCLUDE,
    orderBy: { requestedAt: 'desc' },
  });

  return {
    restaurant: {
      id: table.restaurant.id,
      name: table.restaurant.name,
      slug: table.restaurant.slug,
      description: table.restaurant.description,
      logoUrl: table.restaurant.logoUrl,
      address: table.restaurant.address,
      phone: table.restaurant.phone,
      currency: table.restaurant.currency,
    },
    table: {
      id: table.id,
      tableNumber: table.tableNumber,
      capacity: table.capacity,
    },
    settings: {
      allowPayAtCounter: settings?.allowPayAtCounter ?? true,
      allowCashAtTable: settings?.allowCashAtTable ?? true,
      allowUpi,
      upiId: allowUpi ? (settings?.upiId ?? null) : null,
      upiPayeeName: allowUpi ? (settings?.upiPayeeName ?? null) : null,
      taxEnabled: settings?.taxEnabled ?? false,
      taxPercentage:
        settings?.taxPercentage !== null && settings?.taxPercentage !== undefined
          ? settings.taxPercentage.toFixed(2)
          : null,
      serviceChargeEnabled: settings?.serviceChargeEnabled ?? false,
      serviceChargePercentage:
        settings?.serviceChargePercentage !== null &&
        settings?.serviceChargePercentage !== undefined
          ? settings.serviceChargePercentage.toFixed(2)
          : null,
    },
    categories: categories.map((category) => ({
      ...toMenuCategoryDto(category),
      items: category.items.map(toMenuItemDto),
    })),
    activeWaiterRequest: activeWaiterRequest
      ? toWaiterRequestDto(activeWaiterRequest as WaiterRequestWithRelations)
      : null,
  };
}
