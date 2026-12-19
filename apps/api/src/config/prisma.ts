import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

declare global {
  var __prismaClient: PrismaClient | undefined;
}

export const prisma: PrismaClient =
  globalThis.__prismaClient ??
  new PrismaClient({
    log: env.isDevelopment ? ['warn', 'error'] : ['error'],
  });

if (!env.isProduction) {
  globalThis.__prismaClient = prisma;
}
