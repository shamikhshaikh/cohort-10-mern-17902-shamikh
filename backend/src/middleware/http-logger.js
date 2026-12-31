import { randomUUID } from 'node:crypto';
import { IncomingMessage, ServerResponse } from 'node:http';
import pinoHttp from 'pino-http';

export function httpLogger(logger) {
  return pinoHttp({
    logger,
    genReqId(req, res) {
      const id = randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
    wrapSerializers: false,
    serializers: {
      req(req) {
        if (!(req instanceof IncomingMessage)) return undefined;
        return {
          requestId: typeof req.id === 'string' ? req.id : undefined,
          method: typeof req.method === 'string' ? req.method : undefined,
        };
      },
      res(res) {
        if (!(res instanceof ServerResponse)) return undefined;
        const route = res.req?.route?.path;
        const { errorCode, errorCategory } = res.locals ?? {};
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
  });
}
