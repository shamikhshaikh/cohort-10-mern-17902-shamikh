import { ServerResponse } from 'node:http';
import { hostname } from 'node:os';
import pino from 'pino';

// Register fixed identifiers here as new operations are added.
const diagnosticCodes = [
  'EADDRINUSE', 'EACCES', 'EADDRNOTAVAIL', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT',
  'CONFLICT', 'REQUEST_ERROR', 'SERVER_ERROR', 'RESPONSE_FAILED', 'REQUEST_ABORTED',
];
const identifiers = {
  event: ['server.started', 'request.processed'],
  operation: ['connect', 'listen'],
  category: ['operational', 'unexpected'],
  code: diagnosticCodes,
  errorCode: diagnosticCodes,
};
const host = hostname();

function safeMetadata(fields) {
  const result = {};
  for (const key of ['userId', 'noteId', 'port']) {
    const value = fields[key];
    if (Number.isSafeInteger(value) && value > 0 && (key !== 'port' || value <= 65535)) {
      result[key] = value;
    }
  }
  if (Number.isFinite(fields.responseTime) && fields.responseTime >= 0) {
    result.responseTime = fields.responseTime;
  }
  for (const [key, allowed] of Object.entries(identifiers)) {
    if (allowed.includes(fields[key])) result[key] = fields[key];
  }
  return result;
}

function logMethod(args, method) {
  const [fields, message] = args;
  if (args.length === 1 && typeof fields === 'string') return method.call(this, fields);
  if (!fields || typeof fields !== 'object' || Array.isArray(fields) ||
      args.length > 2 || (args.length === 2 && typeof message !== 'string')) {
    return method.call(this, 'Unsupported log arguments');
  }

  // Never pass the exception to Pino, which can copy its message into msg.
  const exception = fields instanceof Error;
  const data = exception ? {} : safeMetadata(fields);
  if (fields.res instanceof ServerResponse) data.res = fields.res;
  const failed = exception || fields.err || fields.error;
  return method.call(this, data, message ?? (failed ? 'Application error' : 'Application event'));
}

// Child bindings and setBindings bypass logMethod. Filter the assembled record too.
function streamWrite(line) {
  const record = JSON.parse(line);
  const { level, time, req, res, msg } = record;
  return JSON.stringify({
    level,
    time: Number.isSafeInteger(time) ? time : Date.now(),
    pid: process.pid,
    hostname: host,
    req,
    res,
    ...safeMetadata(record),
    msg,
  }) + '\n';
}

export function createLogger(level = process.env.LOG_LEVEL, destination = process.stderr) {
  return pino({
    level: Object.hasOwn(pino.levels.values, level) ? level : 'info',
    // Pino generates its timestamp separately. Ignore any time supplied in bindings.
    serializers: { time: () => undefined, req: () => undefined, res: () => undefined },
    hooks: { logMethod, streamWrite },
  }, destination);
}

export default createLogger();
