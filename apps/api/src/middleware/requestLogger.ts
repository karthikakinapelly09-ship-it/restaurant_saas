import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  if (env.isTest) {
    next();
    return;
  }

  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const timestamp = new Date().toISOString();
    // Log path without query string so query parameters never leak into stdout logs
    const safePath = `${req.baseUrl}${req.path}` || '/';
    console.log(
      `[${timestamp}] ${req.method} ${safePath} ${res.statusCode} - ${elapsedMs.toFixed(1)}ms`,
    );
  });

  next();
}
