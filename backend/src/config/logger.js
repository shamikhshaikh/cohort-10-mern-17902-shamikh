import pino from 'pino';

const sensitiveFields = [
  'password', 'passwordHash', 'password_hash', 'DB_PASSWORD', 'privateKey',
  'token', 'accessToken', 'refreshToken', 'authorization', 'cookie', 'cookies',
  'headers', 'body', 'error', 'err',
];

export function createLogger(level = process.env.LOG_LEVEL, destination = process.stderr) {
  return pino({
    level: Object.hasOwn(pino.levels.values, level) ? level : 'info',
    hooks: {
      logMethod(args, method) {
        // Pino otherwise copies the error message into msg before redaction.
        const [fields, message] = args;
        if (fields instanceof Error || (fields?.err && message === undefined)) {
          return method.call(this, 'Application error');
        }
        return method.apply(this, args);
      },
    },
    redact: {
      paths: sensitiveFields.flatMap(field => [field, `*.${field}`]),
      remove: true,
    },
  }, destination);
}

export default createLogger();
