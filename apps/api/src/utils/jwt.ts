import { StaffRole } from '@restaurant-saas/shared';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { AppError } from './appError.js';

const STAFF_JWT_ISSUER = 'restaurant-saas-api';
const CUSTOMER_JWT_ISSUER = 'restaurant-saas-customer';
const CUSTOMER_ORDER_TOKEN_EXPIRES_IN = '6h';
const JWT_ALGORITHM = 'HS256' as const;

const staffTokenPayloadSchema = z.object({
  sub: z.string().uuid(),
  restaurantId: z.string().uuid(),
  role: z.nativeEnum(StaffRole),
  email: z.string().email(),
  exp: z.number().int().positive(),
  iat: z.number().int().positive(),
});

const customerOrderTokenPayloadSchema = z.object({
  kind: z.literal('customer_order'),
  sub: z.string().uuid(),
  restaurantId: z.string().uuid(),
  tableId: z.string().uuid(),
  exp: z.number().int().positive(),
  iat: z.number().int().positive(),
});

export type StaffTokenPayload = {
  sub: string;
  restaurantId: string;
  role: StaffRole;
  email: string;
};

export type CustomerOrderTokenPayload = z.infer<typeof customerOrderTokenPayloadSchema>;

export function signStaffAccessToken(payload: StaffTokenPayload): string {
  const options: SignOptions = {
    algorithm: JWT_ALGORITHM,
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
    issuer: STAFF_JWT_ISSUER,
  };

  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function verifyStaffAccessToken(token: string): StaffTokenPayload {
  let decoded: unknown;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: [JWT_ALGORITHM],
      issuer: STAFF_JWT_ISSUER,
    });
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new AppError('Authentication token has expired', 401, 'TOKEN_EXPIRED');
    }
    throw new AppError('Invalid authentication token', 401, 'INVALID_TOKEN');
  }

  const parsed = staffTokenPayloadSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new AppError('Malformed authentication token payload', 401, 'INVALID_TOKEN');
  }

  return {
    sub: parsed.data.sub,
    restaurantId: parsed.data.restaurantId,
    role: parsed.data.role,
    email: parsed.data.email,
  };
}

export function signCustomerOrderToken(params: {
  orderId: string;
  restaurantId: string;
  tableId: string;
}): string {
  const payload = {
    kind: 'customer_order' as const,
    sub: params.orderId,
    restaurantId: params.restaurantId,
    tableId: params.tableId,
  };

  return jwt.sign(payload, env.JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: CUSTOMER_ORDER_TOKEN_EXPIRES_IN,
    issuer: CUSTOMER_JWT_ISSUER,
  });
}

export function verifyCustomerOrderToken(token: string): CustomerOrderTokenPayload {
  let decoded: unknown;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: [JWT_ALGORITHM],
      issuer: CUSTOMER_JWT_ISSUER,
    });
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new AppError('Customer order access token has expired', 401, 'ORDER_TOKEN_EXPIRED');
    }
    throw new AppError('Invalid customer order access token', 401, 'INVALID_ORDER_TOKEN');
  }

  const parsed = customerOrderTokenPayloadSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new AppError('Malformed customer order access token', 401, 'INVALID_ORDER_TOKEN');
  }

  return parsed.data;
}
