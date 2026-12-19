import type { HealthCheckResponse } from '@restaurant-saas/shared';
import type { Request, Response } from 'express';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';

export async function getHealthStatus(_req: Request, res: Response): Promise<void> {
  let databaseConnected = false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    databaseConnected = true;
  } catch (error) {
    if (!env.isTest) {
      console.error('Database health check failed:', error);
    }
  }

  const payload: HealthCheckResponse = {
    status: databaseConnected ? 'ok' : 'degraded',
    service: 'restaurant-saas-api',
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
    database: {
      status: databaseConnected ? 'connected' : 'disconnected',
    },
  };

  res.status(databaseConnected ? 200 : 503).json(payload);
}
