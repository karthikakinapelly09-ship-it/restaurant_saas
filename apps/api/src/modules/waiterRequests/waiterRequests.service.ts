import {
  ALLOWED_WAITER_REQUEST_STATUS_TRANSITIONS,
  SOCKET_EVENTS,
  type WaiterRequestDto,
  WaiterRequestStatus,
} from '@restaurant-saas/shared';
import { prisma } from '../../config/prisma.js';
import { emitWaiterRequestEvent } from '../../realtime/socketServer.js';
import { AppError } from '../../utils/appError.js';
import { toWaiterRequestDto, type WaiterRequestWithRelations } from '../../utils/mappers.js';
import { isPrismaKnownError } from '../../utils/prismaErrors.js';
import type { ListWaiterRequestsQueryInput } from './waiterRequests.schema.js';

export const WAITER_REQUEST_INCLUDE = {
  restaurant: {
    select: {
      id: true,
      name: true,
    },
  },
  table: {
    select: {
      id: true,
      tableNumber: true,
    },
  },
  acknowledgedByStaff: {
    select: {
      id: true,
      name: true,
      role: true,
    },
  },
  resolvedByStaff: {
    select: {
      id: true,
      name: true,
      role: true,
    },
  },
} as const;

const ACTIVE_WAITER_STATUSES = [WaiterRequestStatus.PENDING, WaiterRequestStatus.ACKNOWLEDGED];

async function resolveActiveTableByQrToken(qrToken: string) {
  const table = await prisma.table.findUnique({
    where: { qrToken },
    include: {
      restaurant: {
        select: {
          id: true,
          isActive: true,
        },
      },
    },
  });

  if (!table || !table.isActive || !table.restaurant.isActive) {
    throw new AppError('Table QR code is invalid or inactive', 404, 'QR_TOKEN_NOT_FOUND');
  }

  return table;
}

export async function createPublicWaiterRequestByQrToken(
  qrToken: string,
): Promise<WaiterRequestDto> {
  const table = await resolveActiveTableByQrToken(qrToken);

  let created: WaiterRequestWithRelations;
  try {
    created = await prisma.$transaction(async (tx) => {
      // Serialize concurrent waiter requests for the same restaurant table
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`waiter-request:${table.restaurantId}:${table.id}`}))`;

      const existingActive = await tx.waiterRequest.findFirst({
        where: {
          restaurantId: table.restaurantId,
          tableId: table.id,
          status: { in: ACTIVE_WAITER_STATUSES },
        },
        select: { id: true },
      });

      if (existingActive) {
        throw new AppError(
          'An active waiter request already exists for this table',
          409,
          'WAITER_REQUEST_ALREADY_ACTIVE',
        );
      }

      return tx.waiterRequest.create({
        data: {
          restaurantId: table.restaurantId,
          tableId: table.id,
          status: WaiterRequestStatus.PENDING,
        },
        include: WAITER_REQUEST_INCLUDE,
      });
    });
  } catch (error) {
    if (isPrismaKnownError(error, 'P2002')) {
      throw new AppError(
        'An active waiter request already exists for this table',
        409,
        'WAITER_REQUEST_ALREADY_ACTIVE',
      );
    }
    throw error;
  }

  const dto = toWaiterRequestDto(created);
  emitWaiterRequestEvent(SOCKET_EVENTS.WAITER_REQUESTED, dto);
  return dto;
}

export async function getPublicWaiterRequestByQrToken(
  qrToken: string,
  requestId?: string,
): Promise<WaiterRequestDto | null> {
  const table = await resolveActiveTableByQrToken(qrToken);

  const request = await prisma.waiterRequest.findFirst({
    where: {
      restaurantId: table.restaurantId,
      tableId: table.id,
      ...(requestId ? { id: requestId } : { status: { in: ACTIVE_WAITER_STATUSES } }),
    },
    include: WAITER_REQUEST_INCLUDE,
    orderBy: { requestedAt: 'desc' },
  });

  return request ? toWaiterRequestDto(request) : null;
}

export async function listWaiterRequests(
  restaurantId: string,
  query: ListWaiterRequestsQueryInput,
): Promise<WaiterRequestDto[]> {
  const requests = await prisma.waiterRequest.findMany({
    where: {
      restaurantId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.activeOnly ? { status: { in: ACTIVE_WAITER_STATUSES } } : {}),
    },
    include: WAITER_REQUEST_INCLUDE,
    orderBy: { requestedAt: 'desc' },
    take: query.limit ?? 100,
  });

  return requests.map(toWaiterRequestDto);
}

export async function acknowledgeWaiterRequest(
  restaurantId: string,
  staffId: string,
  requestId: string,
): Promise<WaiterRequestDto> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.waiterRequest.findFirst({
      where: {
        id: requestId,
        restaurantId,
      },
      include: WAITER_REQUEST_INCLUDE,
    });

    if (!existing) {
      throw new AppError('Waiter request not found', 404, 'WAITER_REQUEST_NOT_FOUND');
    }

    const currentStatus = existing.status as WaiterRequestStatus;
    const allowedNext = ALLOWED_WAITER_REQUEST_STATUS_TRANSITIONS[currentStatus];
    if (!allowedNext.includes(WaiterRequestStatus.ACKNOWLEDGED)) {
      throw new AppError(
        `Cannot acknowledge waiter request in status ${currentStatus}`,
        409,
        'INVALID_WAITER_REQUEST_TRANSITION',
      );
    }

    return tx.waiterRequest.update({
      where: {
        restaurantId_id: {
          restaurantId,
          id: existing.id,
        },
      },
      data: {
        status: WaiterRequestStatus.ACKNOWLEDGED,
        acknowledgedAt: new Date(),
        acknowledgedByStaffId: staffId,
      },
      include: WAITER_REQUEST_INCLUDE,
    });
  });

  const dto = toWaiterRequestDto(updated);
  emitWaiterRequestEvent(SOCKET_EVENTS.WAITER_ACKNOWLEDGED, dto);
  return dto;
}

export async function resolveWaiterRequest(
  restaurantId: string,
  staffId: string,
  requestId: string,
): Promise<WaiterRequestDto> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.waiterRequest.findFirst({
      where: {
        id: requestId,
        restaurantId,
      },
      include: WAITER_REQUEST_INCLUDE,
    });

    if (!existing) {
      throw new AppError('Waiter request not found', 404, 'WAITER_REQUEST_NOT_FOUND');
    }

    const currentStatus = existing.status as WaiterRequestStatus;
    const allowedNext = ALLOWED_WAITER_REQUEST_STATUS_TRANSITIONS[currentStatus];
    if (!allowedNext.includes(WaiterRequestStatus.RESOLVED)) {
      throw new AppError(
        `Cannot resolve waiter request in status ${currentStatus}`,
        409,
        'INVALID_WAITER_REQUEST_TRANSITION',
      );
    }

    return tx.waiterRequest.update({
      where: {
        restaurantId_id: {
          restaurantId,
          id: existing.id,
        },
      },
      data: {
        status: WaiterRequestStatus.RESOLVED,
        resolvedAt: new Date(),
        resolvedByStaffId: staffId,
      },
      include: WAITER_REQUEST_INCLUDE,
    });
  });

  const dto = toWaiterRequestDto(updated);
  emitWaiterRequestEvent(SOCKET_EVENTS.WAITER_RESOLVED, dto);
  return dto;
}
