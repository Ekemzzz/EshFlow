import { Router } from 'express';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';

export const healthRouter = Router();

healthRouter.get('/live', (_request, response) => {
  response.json({
    status: 'ok',
    service: 'eshflow-backend',
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
  });
});

healthRouter.get('/ready', async (request, response, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    response.json({
      status: 'ready',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    request.log.error({ err: error }, 'Database readiness check failed');
    next(new AppError(503, 'DATABASE_UNAVAILABLE', 'The database is not available.'));
  }
});
