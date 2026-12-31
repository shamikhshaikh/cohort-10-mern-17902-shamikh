import { STATUS_CODES } from 'node:http';
import { AppError } from '../app-error.js';

/** @typedef {{errorCode?: string, errorCategory?: 'operational' | 'unexpected'}} ErrorLocals */

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {void}
 */
export function notFound(req, res, next) {
  next(new AppError(404, 'REQUEST_ERROR'));
}

/**
 * @param {unknown} error
 * @param {import('express').Request} req
 * @param {import('express').Response<unknown, ErrorLocals>} res
 * @param {import('express').NextFunction} next
 * @returns {void | import('express').Response<unknown, ErrorLocals>}
 */
export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    res.locals.errorCode = 'RESPONSE_FAILED';
    return res.destroy();
  }

  const known = AppError.isTrusted(error);
  const status = known ? error.status : 500;
  const code = known ? error.code : 'SERVER_ERROR';

  res.locals.errorCode = code;
  res.locals.errorCategory = known ? 'operational' : 'unexpected';
  res.status(status).json({ error: { code, message: STATUS_CODES[status], requestId: req.id } });
}
