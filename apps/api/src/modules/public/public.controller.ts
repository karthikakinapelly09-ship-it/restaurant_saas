import type { ApiSuccessResponse, PublicMenuByQrResponseDto } from '@restaurant-saas/shared';
import type { Request, Response } from 'express';
import { getPublicMenuByQrToken } from './public.service.js';

export async function getPublicMenuByQrHandler(req: Request, res: Response): Promise<void> {
  const qrToken = req.params.qrToken as string;
  const restaurantSlug = req.query.restaurantSlug as string | undefined;
  const data = await getPublicMenuByQrToken(qrToken, restaurantSlug);
  const payload: ApiSuccessResponse<PublicMenuByQrResponseDto> = { success: true, data };
  res.status(200).json(payload);
}
