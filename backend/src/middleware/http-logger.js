import { randomUUID } from 'node:crypto';
import { IncomingMessage, ServerResponse } from 'node:http';
import { pinoHttp } from 'pino-http';

/** @import { Request } from 'express' */
/** @typedef {import('express').Response<unknown, import('./error-handler.js').ErrorLocals>} LogResponse */
/** @typedef {{requestId?: string, method?: string}} RequestLog */
/** @typedef {{statusCode?: number, route: string, errorCode?: string, category?: string}} ResponseLog */

/**
 * @param {import('pino').Logger} logger
 * @returns {import('pino-http').HttpLogger<Request, LogResponse>}
 */
export function httpLogger(logger) {
  /** @type {import('pino-http').Options<Request, LogResponse>} */
  const options = {
    logger,
    genReqId(req, res) {
      const id = randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
    wrapSerializers: false,
    serializers: {
      /**
       * @param {unknown} req
       * @returns {RequestLog | undefined}
       */
      req(req) {
        if (!(req instanceof IncomingMessage)) return undefined;
        return {
          requestId: typeof req.id === 'string' ? req.id : undefined,
          method: typeof req.method === 'string' ? req.method : undefined,
        };
      },
      /**
       * @param {unknown} res
       * @returns {ResponseLog | undefined}
       */
      res(res) {
        if (!(res instanceof ServerResponse)) return undefined;
        const response = /** @type {ServerResponse & Partial<LogResponse>} */ (res);
        const route = response.req?.route?.path;
        const { errorCode, errorCategory } = response.locals ?? {};
        return {
          statusCode: res.headersSent && Number.isInteger(res.statusCode) ? res.statusCode : undefined,
          route: typeof route === 'string' ? route : 'unmatched',
          errorCode: typeof errorCode === 'string' ? errorCode : undefined,
          category: typeof errorCategory === 'string' ? errorCategory : undefined,
        };
      },
      err: () => undefined,
    },
    customLogLevel(req, res, error) {
      if (error || res.locals.errorCode === 'RESPONSE_FAILED') return 'error';
      if (!res.writableFinished) {
        res.locals.errorCode = 'REQUEST_ABORTED';
        return res.headersSent && res.statusCode >= 500 ? 'error' : 'warn';
      }
      if (res.statusCode >= 500) return 'error';
      return res.statusCode >= 400 ? 'warn' : 'info';
    },
  };
  return pinoHttp(options);
}
