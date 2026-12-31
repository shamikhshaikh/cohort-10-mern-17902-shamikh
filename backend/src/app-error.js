import { STATUS_CODES } from 'node:http';

const trustedErrors = new WeakSet();

export class AppError extends Error {
  constructor(status, code) {
    if (!Number.isInteger(status) || status < 400 || status > 599 || !STATUS_CODES[status]) {
      throw new RangeError('Expected a standard HTTP error status');
    }
    if (typeof code !== 'string' || !/^[A-Z][A-Z0-9_]{0,63}$/.test(code)) {
      throw new TypeError('Expected a public application error code');
    }

    super(STATUS_CODES[status]);
    this.status = status;
    this.code = code;
    Object.freeze(this);
    trustedErrors.add(this);
  }

  static isTrusted(error) {
    return trustedErrors.has(error);
  }
}
