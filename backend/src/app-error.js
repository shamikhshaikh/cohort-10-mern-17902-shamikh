import { STATUS_CODES } from 'node:http';

/** @type {WeakSet<object>} */
const trustedErrors = new WeakSet();

export class AppError extends Error {
  /**
   * @param {unknown} status Standard HTTP error status, validated at runtime.
   * @param {unknown} code Public application code, validated at runtime.
   */
  constructor(status, code) {
    if (typeof status !== 'number' || !Number.isInteger(status) || status < 400 || status > 599 || !STATUS_CODES[status]) {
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

  /**
   * @param {unknown} error
   * @returns {error is AppError}
   */
  static isTrusted(error) {
    return typeof error === 'object' && error !== null && trustedErrors.has(error);
  }
}
