import express from 'express';
import logger from './config/logger.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { httpLogger } from './middleware/http-logger.js';
import healthRoutes from './routes/health.routes.js';

/**
 * @param {import('pino').Logger} [log]
 * @param {import('express').Router} [routes]
 * @returns {import('express').Express}
 */
export function createApp(log = logger, routes = healthRoutes) {
  const app = express();
  app.use(httpLogger(log));
  app.use(routes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export default createApp();
