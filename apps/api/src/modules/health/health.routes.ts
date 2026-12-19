import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { getHealthStatus } from './health.controller.js';

export const healthRouter = Router();

healthRouter.get('/', asyncHandler(getHealthStatus));
