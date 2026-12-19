import type {
  AuthLoginResponseDto,
  AuthMeResponseDto,
  AuthRestaurantSummary,
  StaffDto,
  StaffRole,
} from '@restaurant-saas/shared';
import type { Restaurant, Staff } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import type { AuthenticatedStaffContext } from '../../types/index.js';
import { AppError } from '../../utils/appError.js';
import { signStaffAccessToken } from '../../utils/jwt.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import type { LoginBodyInput } from './auth.schema.js';

// Used to burn equal CPU time when email/restaurant lookup misses, reducing login timing leaks
let dummyPasswordHashPromise: Promise<string> | null = null;
function getDummyPasswordHash(): Promise<string> {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword('timing-mitigation-dummy-password');
  }
  return dummyPasswordHashPromise;
}

function toStaffDto(staff: Omit<Staff, 'passwordHash'>): StaffDto {
  return {
    id: staff.id,
    restaurantId: staff.restaurantId,
    name: staff.name,
    email: staff.email,
    role: staff.role as StaffRole,
    isActive: staff.isActive,
    createdAt: staff.createdAt.toISOString(),
    updatedAt: staff.updatedAt.toISOString(),
  };
}

function toRestaurantSummary(
  restaurant: Pick<Restaurant, 'id' | 'name' | 'slug' | 'currency' | 'isActive'>,
): AuthRestaurantSummary {
  return {
    id: restaurant.id,
    name: restaurant.name,
    slug: restaurant.slug,
    currency: restaurant.currency,
    isActive: restaurant.isActive,
  };
}

export async function loginStaff(input: LoginBodyInput): Promise<AuthLoginResponseDto> {
  let matchedStaff: (Staff & { restaurant: Restaurant }) | null = null;

  if (input.restaurantSlug) {
    const restaurant = await prisma.restaurant.findUnique({
      where: { slug: input.restaurantSlug },
    });

    if (!restaurant) {
      await verifyPassword(input.password, await getDummyPasswordHash());
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const staff = await prisma.staff.findUnique({
      where: {
        restaurantId_email: {
          restaurantId: restaurant.id,
          email: input.email,
        },
      },
      include: { restaurant: true },
    });

    matchedStaff = staff;
  } else {
    const matches = await prisma.staff.findMany({
      where: { email: input.email },
      include: { restaurant: true },
      take: 2,
    });

    if (matches.length > 1) {
      throw new AppError(
        'Multiple restaurants match this email. Please specify restaurantSlug.',
        400,
        'RESTAURANT_SLUG_REQUIRED',
      );
    }

    matchedStaff = matches[0] ?? null;
  }

  if (!matchedStaff) {
    await verifyPassword(input.password, await getDummyPasswordHash());
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const passwordValid = await verifyPassword(input.password, matchedStaff.passwordHash);
  if (!passwordValid) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  if (!matchedStaff.isActive) {
    throw new AppError('Staff account is inactive', 403, 'ACCOUNT_DISABLED');
  }

  if (!matchedStaff.restaurant.isActive) {
    throw new AppError('Restaurant account is inactive', 403, 'RESTAURANT_INACTIVE');
  }

  const accessToken = signStaffAccessToken({
    sub: matchedStaff.id,
    restaurantId: matchedStaff.restaurantId,
    role: matchedStaff.role as StaffRole,
    email: matchedStaff.email,
  });

  const { passwordHash: _omittedPasswordHash, restaurant, ...safeStaff } = matchedStaff;
  void _omittedPasswordHash;

  return {
    accessToken,
    expiresIn: env.JWT_EXPIRES_IN,
    staff: toStaffDto(safeStaff),
    restaurant: toRestaurantSummary(restaurant),
  };
}

export async function getAuthenticatedStaffProfile(
  auth: AuthenticatedStaffContext,
): Promise<AuthMeResponseDto> {
  const staff = await prisma.staff.findFirst({
    where: {
      id: auth.staffId,
      restaurantId: auth.restaurantId,
    },
    select: {
      id: true,
      restaurantId: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
      restaurant: {
        select: {
          id: true,
          name: true,
          slug: true,
          currency: true,
          isActive: true,
        },
      },
    },
  });

  if (!staff) {
    throw new AppError('Staff account not found', 404, 'STAFF_NOT_FOUND');
  }

  const { restaurant, ...safeStaff } = staff;
  return {
    staff: toStaffDto(safeStaff),
    restaurant: toRestaurantSummary(restaurant),
  };
}
