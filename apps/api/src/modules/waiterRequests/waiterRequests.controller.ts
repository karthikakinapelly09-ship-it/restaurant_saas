import type { ApiSuccessResponse, WaiterRequestDto } from '@restaurant-saas/shared';
import type { Request, Response } from 'express';
import type {
  ListWaiterRequestsQueryInput,
  PublicWaiterRequestQueryInput,
} from './waiterRequests.schema.js';
import {
  acknowledgeWaiterRequest,
  createPublicWaiterRequestByQrToken,
  getPublicWaiterRequestByQrToken,
  listWaiterRequests,
  resolveWaiterRequest,
} from './waiterRequests.service.js';

export async function createPublicWaiterRequestHandler(req: Request, res: Response): Promise<void> {
  const qrToken = req.params.qrToken as string;
  const waiterRequest = await createPublicWaiterRequestByQrToken(qrToken);
  const payload: ApiSuccessResponse<WaiterRequestDto> = {
    success: true,
    data: waiterRequest,
  };
  res.status(201).json(payload);
}

export async function getPublicWaiterRequestHandler(req: Request, res: Response): Promise<void> {
  const qrToken = req.params.qrToken as string;
  const query = req.query as unknown as PublicWaiterRequestQueryInput;
  const waiterRequest = await getPublicWaiterRequestByQrToken(qrToken, query.requestId);
  const payload: ApiSuccessResponse<WaiterRequestDto | null> = {
    success: true,
    data: waiterRequest,
  };
  res.status(200).json(payload);
}

export async function listWaiterRequestsHandler(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListWaiterRequestsQueryInput;
  const requests = await listWaiterRequests(req.auth!.restaurantId, query);
  const payload: ApiSuccessResponse<WaiterRequestDto[]> = {
    success: true,
    data: requests,
  };
  res.status(200).json(payload);
}

export async function acknowledgeWaiterRequestHandler(req: Request, res: Response): Promise<void> {
  const requestId = req.params.requestId as string;
  const updated = await acknowledgeWaiterRequest(
    req.auth!.restaurantId,
    req.auth!.staffId,
    requestId,
  );
  const payload: ApiSuccessResponse<WaiterRequestDto> = {
    success: true,
    data: updated,
  };
  res.status(200).json(payload);
}

export async function resolveWaiterRequestHandler(req: Request, res: Response): Promise<void> {
  const requestId = req.params.requestId as string;
  const updated = await resolveWaiterRequest(req.auth!.restaurantId, req.auth!.staffId, requestId);
  const payload: ApiSuccessResponse<WaiterRequestDto> = {
    success: true,
    data: updated,
  };
  res.status(200).json(payload);
}
