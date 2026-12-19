import type { ApiSuccessResponse, TableDto } from '@restaurant-saas/shared';
import type { Request, Response } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import type { CreateTableBodyInput, UpdateTableBodyInput } from './tables.schema.js';
import {
  createTable,
  deleteTable,
  getTableByQrTokenForStaff,
  listTables,
  regenerateTableQrToken,
  updateTable,
} from './tables.service.js';

export async function listTablesHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const includeInactive = req.query.includeInactive as unknown as boolean | undefined;
  const data = await listTables(restaurantId, Boolean(includeInactive));
  const payload: ApiSuccessResponse<TableDto[]> = { success: true, data };
  res.status(200).json(payload);
}

export async function getTableByQrHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const qrToken = req.params.qrToken as string;
  const data = await getTableByQrTokenForStaff(restaurantId, qrToken);
  const payload: ApiSuccessResponse<TableDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function createTableHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const data = await createTable(restaurantId, req.body as CreateTableBodyInput);
  const payload: ApiSuccessResponse<TableDto> = { success: true, data };
  res.status(201).json(payload);
}

export async function updateTableHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const tableId = req.params.tableId as string;
  const data = await updateTable(restaurantId, tableId, req.body as UpdateTableBodyInput);
  const payload: ApiSuccessResponse<TableDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function regenerateTableQrHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const tableId = req.params.tableId as string;
  const data = await regenerateTableQrToken(restaurantId, tableId);
  const payload: ApiSuccessResponse<TableDto> = { success: true, data };
  res.status(200).json(payload);
}

export async function deleteTableHandler(req: Request, res: Response): Promise<void> {
  const { restaurantId } = getAuthContext(req);
  const tableId = req.params.tableId as string;
  await deleteTable(restaurantId, tableId);
  const payload: ApiSuccessResponse<{ deleted: true; id: string }> = {
    success: true,
    data: { deleted: true, id: tableId },
  };
  res.status(200).json(payload);
}
