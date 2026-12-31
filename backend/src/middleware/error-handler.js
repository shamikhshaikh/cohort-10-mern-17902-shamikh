import { STATUS_CODES } from 'node:http';

export function notFound(req, res, next) {
  next(Object.assign(new Error(), { status: 404 }));
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    res.locals.errorCode = 'RESPONSE_FAILED';
    return res.destroy();
  }

  const status = error.status ?? error.statusCode;
  const validStatus = Number.isInteger(status) && status >= 400 && status <= 599;
  const statusCode = validStatus ? status : 500;
  const message = STATUS_CODES[statusCode] ?? 'Request failed';
  const code = statusCode >= 500 ? 'SERVER_ERROR' : 'REQUEST_ERROR';

  res.locals.errorCode = code;
  res.status(statusCode).json({ error: { code, message, requestId: req.id } });
}
