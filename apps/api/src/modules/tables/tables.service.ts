import crypto from 'node:crypto';
import type { TableDto } from '@restaurant-saas/shared';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/appError.js';
import { toTableDto } from '../../utils/mappers.js';
import { isPrismaKnownError } from '../../utils/prismaErrors.js';
import type { CreateTableBodyInput, UpdateTableBodyInput } from './tables.schema.js';

function generateQrToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

async function assertTableOwnership(restaurantId: string, tableId: string): Promise<void> {
  const table = await prisma.table.findFirst({
    where: { id: tableId, restaurantId },
    select: { id: true },
  });

  if (!table) {
    throw new AppError('Table not found for this restaurant', 404, 'TABLE_NOT_FOUND');
  }
}

export async function listTables(
  restaurantId: string,
  includeInactive = false,
): Promise<TableDto[]> {
  const tables = await prisma.table.findMany({
    where: {
      restaurantId,
      ...(includeInactive ? {} : { isActive: true }),
    },
    orderBy: [{ tableNumber: 'asc' }],
  });

  return tables.map(toTableDto);
}

export async function getTableByQrTokenForStaff(
  restaurantId: string,
  qrToken: string,
): Promise<TableDto> {
  const table = await prisma.table.findFirst({
    where: {
      restaurantId,
      qrToken,
    },
  });

  if (!table) {
    throw new AppError('Table QR token not found for this restaurant', 404, 'TABLE_NOT_FOUND');
  }

  return toTableDto(table);
}

export async function createTable(
  restaurantId: string,
  input: CreateTableBodyInput,
): Promise<TableDto> {
  try {
    const created = await prisma.table.create({
      data: {
        restaurantId,
        tableNumber: input.tableNumber,
        qrToken: generateQrToken(),
        capacity: input.capacity,
        isActive: input.isActive ?? true,
      },
    });
    return toTableDto(created);
  } catch (error) {
    if (isPrismaKnownError(error, 'P2002')) {
      throw new AppError(
        'A table with this tableNumber already exists in your restaurant',
        409,
        'DUPLICATE_TABLE',
      );
    }
    throw error;
  }
}

export async function updateTable(
  restaurantId: string,
  tableId: string,
  input: UpdateTableBodyInput,
): Promise<TableDto> {
  await assertTableOwnership(restaurantId, tableId);

  try {
    const updated = await prisma.table.update({
      where: {
        restaurantId_id: {
          restaurantId,
          id: tableId,
        },
      },
      data: {
        ...(input.tableNumber !== undefined ? { tableNumber: input.tableNumber } : {}),
        ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    return toTableDto(updated);
  } catch (error) {
    if (isPrismaKnownError(error, 'P2002')) {
      throw new AppError(
        'A table with this tableNumber already exists in your restaurant',
        409,
        'DUPLICATE_TABLE',
      );
    }
    throw error;
  }
}

export async function regenerateTableQrToken(
  restaurantId: string,
  tableId: string,
): Promise<TableDto> {
  await assertTableOwnership(restaurantId, tableId);

  const updated = await prisma.table.update({
    where: {
      restaurantId_id: {
        restaurantId,
        id: tableId,
      },
    },
    data: {
      qrToken: generateQrToken(),
    },
  });

  return toTableDto(updated);
}

export async function deleteTable(restaurantId: string, tableId: string): Promise<void> {
  await assertTableOwnership(restaurantId, tableId);

  try {
    await prisma.table.delete({
      where: {
        restaurantId_id: {
          restaurantId,
          id: tableId,
        },
      },
    });
  } catch (error) {
    if (isPrismaKnownError(error, 'P2003')) {
      throw new AppError(
        'Cannot delete a table with existing orders; deactivate it instead',
        409,
        'TABLE_IN_USE',
      );
    }
    throw error;
  }
}
