import type {
  ApiSuccessResponse,
  AuthLoginResponseDto,
  AuthMeResponseDto,
} from '@restaurant-saas/shared';
import type { Request, Response } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import type { LoginBodyInput } from './auth.schema.js';
import { getAuthenticatedStaffProfile, loginStaff } from './auth.service.js';

export async function loginHandler(req: Request, res: Response): Promise<void> {
  const result = await loginStaff(req.body as LoginBodyInput);
  const payload: ApiSuccessResponse<AuthLoginResponseDto> = {
    success: true,
    data: result,
  };
  res.status(200).json(payload);
}

export async function meHandler(req: Request, res: Response): Promise<void> {
  const auth = getAuthContext(req);
  const result = await getAuthenticatedStaffProfile(auth);
  const payload: ApiSuccessResponse<AuthMeResponseDto> = {
    success: true,
    data: result,
  };
  res.status(200).json(payload);
}
