import { StaffRole } from '@restaurant-saas/shared';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { prisma } from '../config/prisma.js';
import type { AuthenticatedStaffContext } from '../types/index.js';
import { AppError } from '../utils/appError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyStaffAccessToken } from '../utils/jwt.js';

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header) {
    throw new AppError('Authorization header is required', 401, 'UNAUTHORIZED');
  }

  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw new AppError(
      'Authorization header must use Bearer token format',
      401,
      'INVALID_AUTH_HEADER',
    );
  }

  return token;
}

export function getAuthContext(req: Request): AuthenticatedStaffContext {
  if (!req.auth) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return req.auth;
}

/**
 * Verifies the staff JWT, loads the staff & restaurant record from PostgreSQL
 * scoped by (staffId, restaurantId), and ensures both remain active.
 */
export const authenticateStaff: RequestHandler = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const token = extractBearerToken(req);
    const payload = verifyStaffAccessToken(token);

    const staff = await prisma.staff.findFirst({
      where: {
        id: payload.sub,
        restaurantId: payload.restaurantId,
      },
      select: {
        id: true,
        restaurantId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        restaurant: {
          select: {
            slug: true,
            isActive: true,
          },
        },
      },
    });

    if (!staff) {
      throw new AppError('Staff account not found for token tenant', 401, 'UNAUTHORIZED');
    }

    if (!staff.isActive) {
      throw new AppError('Staff account is inactive', 403, 'ACCOUNT_DISABLED');
    }

    if (!staff.restaurant.isActive) {
      throw new AppError('Restaurant account is inactive', 403, 'RESTAURANT_INACTIVE');
    }

    req.auth = {
      staffId: staff.id,
      restaurantId: staff.restaurantId,
      restaurantSlug: staff.restaurant.slug,
      role: staff.role as StaffRole,
      email: staff.email,
      name: staff.name,
    };

    next();
  },
);

/**
 * Restricts access to staff members with one of the specified roles.
 */
export function requireRoles(...allowedRoles: StaffRole[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const auth = getAuthContext(req);

    if (!allowedRoles.includes(auth.role)) {
      throw new AppError('You do not have permission to perform this action', 403, 'FORBIDDEN');
    }

    next();
  };
}

interface RestaurantScopeOptions {
  param?: string;
  bodyField?: string;
  queryField?: string;
}

/**
 * Enforces tenant isolation when a route accepts an explicit restaurant identifier
 * in params, body, or query, ensuring an authenticated staff member can never access
 * another restaurant's resources.
 */
export function requireRestaurantScope(
  options: RestaurantScopeOptions = { param: 'restaurantId' },
): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const auth = getAuthContext(req);

    const candidates: Array<unknown> = [];
    if (options.param && req.params[options.param] !== undefined) {
      candidates.push(req.params[options.param]);
    }
    if (
      options.bodyField &&
      typeof req.body === 'object' &&
      req.body !== null &&
      options.bodyField in req.body
    ) {
      candidates.push((req.body as Record<string, unknown>)[options.bodyField]);
    }
    if (options.queryField && req.query[options.queryField] !== undefined) {
      candidates.push(req.query[options.queryField]);
    }

    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate !== auth.restaurantId) {
        throw new AppError(
          'Access denied for the requested restaurant',
          403,
          'TENANT_ACCESS_DENIED',
        );
      }
    }

    next();
  };
}
