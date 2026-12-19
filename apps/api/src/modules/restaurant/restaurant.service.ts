import { Prisma } from '@prisma/client';
import type { RestaurantSettingsDto, RestaurantWithSettingsDto } from '@restaurant-saas/shared';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/appError.js';
import { toRestaurantDto, toRestaurantSettingsDto } from '../../utils/mappers.js';
import type {
  UpdateRestaurantBodyInput,
  UpdateRestaurantSettingsBodyInput,
} from './restaurant.schema.js';

export async function getRestaurantWithSettings(
  restaurantId: string,
): Promise<RestaurantWithSettingsDto> {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: { settings: true },
  });

  if (!restaurant) {
    throw new AppError('Restaurant not found', 404, 'RESTAURANT_NOT_FOUND');
  }

  return {
    restaurant: toRestaurantDto(restaurant),
    settings: restaurant.settings ? toRestaurantSettingsDto(restaurant.settings) : null,
  };
}

export async function updateRestaurantDetails(
  restaurantId: string,
  input: UpdateRestaurantBodyInput,
): Promise<RestaurantWithSettingsDto> {
  const updated = await prisma.restaurant.update({
    where: { id: restaurantId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
    },
    include: { settings: true },
  });

  return {
    restaurant: toRestaurantDto(updated),
    settings: updated.settings ? toRestaurantSettingsDto(updated.settings) : null,
  };
}

export async function getRestaurantSettings(restaurantId: string): Promise<RestaurantSettingsDto> {
  const settings = await prisma.restaurantSettings.findUnique({
    where: { restaurantId },
  });

  if (!settings) {
    throw new AppError('Restaurant settings not found', 404, 'SETTINGS_NOT_FOUND');
  }

  return toRestaurantSettingsDto(settings);
}

export async function updateRestaurantSettings(
  restaurantId: string,
  input: UpdateRestaurantSettingsBodyInput,
): Promise<RestaurantSettingsDto> {
  const existing = await prisma.restaurantSettings.findUnique({
    where: { restaurantId },
  });

  const nextAllowUpi = input.allowUpi ?? existing?.allowUpi ?? true;
  const nextUpiId = input.upiId !== undefined ? input.upiId : (existing?.upiId ?? null);
  const nextTaxEnabled = input.taxEnabled ?? existing?.taxEnabled ?? true;
  const nextTaxPct =
    input.taxPercentage !== undefined
      ? input.taxPercentage
      : existing?.taxPercentage !== null && existing?.taxPercentage !== undefined
        ? existing.taxPercentage.toFixed(2)
        : null;
  const nextServiceEnabled = input.serviceChargeEnabled ?? existing?.serviceChargeEnabled ?? false;
  const nextServicePct =
    input.serviceChargePercentage !== undefined
      ? input.serviceChargePercentage
      : existing?.serviceChargePercentage !== null &&
          existing?.serviceChargePercentage !== undefined
        ? existing.serviceChargePercentage.toFixed(2)
        : null;

  if (nextAllowUpi && !nextUpiId) {
    throw new AppError('upiId is required when UPI payment is enabled', 400, 'VALIDATION_ERROR');
  }

  if (nextTaxEnabled && nextTaxPct === null) {
    throw new AppError('taxPercentage is required when tax is enabled', 400, 'VALIDATION_ERROR');
  }

  if (nextServiceEnabled && nextServicePct === null) {
    throw new AppError(
      'serviceChargePercentage is required when service charge is enabled',
      400,
      'VALIDATION_ERROR',
    );
  }

  const saved = await prisma.restaurantSettings.upsert({
    where: { restaurantId },
    update: {
      ...(input.allowPayAtCounter !== undefined
        ? { allowPayAtCounter: input.allowPayAtCounter }
        : {}),
      ...(input.allowCashAtTable !== undefined ? { allowCashAtTable: input.allowCashAtTable } : {}),
      ...(input.allowUpi !== undefined ? { allowUpi: input.allowUpi } : {}),
      ...(input.upiId !== undefined ? { upiId: input.upiId } : {}),
      ...(input.upiPayeeName !== undefined ? { upiPayeeName: input.upiPayeeName } : {}),
      ...(input.taxEnabled !== undefined ? { taxEnabled: input.taxEnabled } : {}),
      ...(input.taxPercentage !== undefined
        ? {
            taxPercentage:
              input.taxPercentage !== null ? new Prisma.Decimal(input.taxPercentage) : null,
          }
        : {}),
      ...(input.serviceChargeEnabled !== undefined
        ? { serviceChargeEnabled: input.serviceChargeEnabled }
        : {}),
      ...(input.serviceChargePercentage !== undefined
        ? {
            serviceChargePercentage:
              input.serviceChargePercentage !== null
                ? new Prisma.Decimal(input.serviceChargePercentage)
                : null,
          }
        : {}),
    },
    create: {
      restaurantId,
      allowPayAtCounter: input.allowPayAtCounter ?? true,
      allowCashAtTable: input.allowCashAtTable ?? true,
      allowUpi: nextAllowUpi,
      upiId: nextUpiId,
      upiPayeeName: input.upiPayeeName ?? null,
      taxEnabled: nextTaxEnabled,
      taxPercentage: nextTaxPct !== null ? new Prisma.Decimal(nextTaxPct) : null,
      serviceChargeEnabled: nextServiceEnabled,
      serviceChargePercentage: nextServicePct !== null ? new Prisma.Decimal(nextServicePct) : null,
    },
  });

  return toRestaurantSettingsDto(saved);
}
