import { randomUUID } from 'node:crypto';
import pinoHttp from 'pino-http';

export function httpLogger(logger) {
  return pinoHttp({
    logger,
    genReqId(req, res) {
      const id = randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
    // Only serialize approved fields. Raw URLs, headers and errors may contain secrets.
    wrapSerializers: false,
    serializers: {
      req: req => ({ requestId: req.id, method: req.method }),
      res: res => ({
        statusCode: res.statusCode,
        route: res.req.route?.path ?? 'unmatched',
        errorCode: res.locals.errorCode,
      }),
      err: () => undefined,
    },
    customLogLevel(req, res, error) {
      if (error || res.statusCode >= 500 || res.locals.errorCode === 'RESPONSE_FAILED') return 'error';
      return res.statusCode >= 400 ? 'warn' : 'info';
    },
  });
}
