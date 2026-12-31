import { spawnSync } from 'node:child_process';
import { get, IncomingMessage } from 'node:http';
import { once } from 'node:events';
import { expect } from 'chai';
import { json, Router } from 'express';
import { AppError } from '../src/app-error.js';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';

/**
 * @typedef {object} LogRecord
 * @property {number} level
 * @property {number} time
 * @property {string} msg
 * @property {number} [userId]
 * @property {number} [responseTime]
 * @property {import('../src/middleware/http-logger.js').RequestLog} [req]
 * @property {import('../src/middleware/http-logger.js').ResponseLog} [res]
 */

/**
 * @param {string} line
 * @returns {LogRecord}
 */
function parseLog(line) {
  return JSON.parse(line);
}

describe('Application logger', () => {
  it('defaults to info and filters messages at the configured threshold', () => {
    /** @type {Array<[string, string[]]>} */
    const cases = [
      ['', ['info', 'error']],
      ['error', ['error']],
      ['debug', ['debug', 'info', 'error']],
    ];
    for (const [level, expected] of cases) {
      /** @type {string[]} */
      const messages = [];
      const log = createLogger(level, { write: line => messages.push(parseLog(line).msg) });
      log.debug('debug');
      log.info('info');
      log.error('error');
      expect(messages).to.deep.equal(expected);
    }
  });

  const unsupported = [undefined, '', 'invalid', 'silent', 'INFO'];
  for (const level of [...unsupported, 'trace', 'debug', 'info', 'warn', 'error', 'fatal']) {
    it(`initializes LOG_LEVEL=${level} in isolation and writes JSON to stderr`, () => {
      const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
        import log from './src/config/logger.js';
        log.fatal(log.level);
      `], {
        env: level === undefined ? {} : { LOG_LEVEL: level },
        encoding: 'utf8',
        timeout: 3000,
      });
      expect(result.status).to.equal(0);
      expect(result.stdout).to.equal('');
      const expected = unsupported.includes(level) ? 'info' : level;
      expect(parseLog(result.stderr).msg).to.equal(expected);
    });
  }

  it('keeps fatal startup diagnostics visible with LOG_LEVEL=silent', () => {
    const result = spawnSync(process.execPath, ['src/server.js'], {
      env: { LOG_LEVEL: 'silent', PORT: '0' },
      encoding: 'utf8',
      timeout: 3000,
    });
    expect(result.status).to.equal(1);
    expect(result.stdout).to.equal('');
    const diagnostic = parseLog(result.stderr);
    expect(diagnostic.level).to.equal(60);
    expect(diagnostic.msg).to.include('PORT');
  });

  it('retains safe diagnostic context and fixed messages without exception data', () => {
    /** @type {LogRecord[]} */
    const logs = [];
    const log = createLogger('info', { write: line => logs.push(parseLog(line)) });
    const err = new Error('secret-driver-message');
    log.error({ err, operation: 'connect', code: 'ECONNREFUSED' });
    log.error({ error: err, category: 'unexpected' }, 'Connection failed');
    log.error(err, 'Operation failed');
    expect(logs[0]).to.include({ operation: 'connect', code: 'ECONNREFUSED' });
    expect(logs[1]).to.include({ category: 'unexpected', msg: 'Connection failed' });
    expect(logs[2].msg).to.equal('Operation failed');
    expect(JSON.stringify(logs)).not.to.match(/secret|stack/);
  });

  it('does not copy raw exceptions into messages or stacks', () => {
    /** @type {string[]} */
    const logs = [];
    const log = createLogger('info', { write: line => logs.push(line) });
    const err = new Error('secret-driver-details');
    log.error(err);
    log.error({ err });
    log.error({ err }, 'Database operation failed');
    expect(logs).to.have.length(3);
    expect(logs.join('')).not.to.include('secret');
    expect(logs.join('')).not.to.include('stack');
  });

  it('preserves Pino timestamps despite root and child time bindings', () => {
    /** @type {LogRecord[]} */
    const records = [];
    const log = createLogger('info', { write: line => records.push(parseLog(line)) });
    const start = Date.now();
    log.setBindings({ time: 42 });
    log.info('Root');
    const child = log.child({ time: start - 60000 });
    child.info('Child');
    child.setBindings({ time: start + 60000 });
    child.info('Updated child');
    const end = Date.now();

    expect(records).to.have.length(3);
    for (const { time } of records) {
      expect(Number.isSafeInteger(time)).to.equal(true);
      expect(time).to.be.within(start, end);
    }
  });

  it('filters persistent bindings on the root, children and grandchildren', () => {
    /** @type {string[]} */
    const lines = [];
    const log = createLogger('info', { write: line => lines.push(line) });
    log.setBindings({
      userId: 7, Authorization: 'secret', ctx: { password: 'secret' },
      req: { token: 'secret' }, res: { body: 'secret' }, msg: 'secret', hostname: 'secret',
    });
    log.info('Root');
    const child = log.child({ noteId: 9, events: [{ token: 'secret' }] });
    child.error('Child');
    const grandchild = child.child({ Cookie: 'secret', operation: 'connect' });
    grandchild.setBindings({ config: { DB_PASSWORD: 'secret' }, privateKey: 'secret' });
    grandchild.warn('Grandchild');

    expect(lines.join('')).not.to.include('secret');
    /** @type {LogRecord[]} */
    const records = lines.map(parseLog);
    expect(records).to.have.length(3);
    expect(records[0]).to.include({ userId: 7, level: 30, pid: process.pid });
    expect(records[1]).to.include({ userId: 7, noteId: 9, level: 50 });
    expect(records[2]).to.include({ userId: 7, noteId: 9, operation: 'connect', level: 40 });
  });

  it('rejects invalid direct and persistent metadata without losing valid values', () => {
    /** @type {LogRecord[]} */
    const records = [];
    const log = createLogger('info', { write: line => records.push(parseLog(line)) });
    const bad = {
      userId: '7', noteId: -1, port: 65536, responseTime: -1, requestId: 'untrusted',
      operation: 'private text', event: 'not an event', category: ['nested'],
      code: 'not public', errorCode: 'Bearer secret',
    };
    log.info(bad, 'Direct');
    log.child(bad).info('Child');
    log.child({ event: 'secret', operation: 'synthetic-secret', code: 'SECRET' })
      .error({ category: 'secret', errorCode: 'SECRET' }, 'Unapproved identifiers');
    for (const record of records) {
      for (const key of Object.keys(bad)) expect(record).not.to.have.property(key);
    }
    const good = { port: 65535, responseTime: 0, event: 'server.started', errorCode: 'CONFLICT' };
    log.info(good, 'Server started');
    expect(records.at(-1)).to.include(good);
  });

  it('supports fixed messages and rejects interpolation without printing its arguments', () => {
    /** @type {string[]} */
    const lines = [];
    const log = createLogger('info', { write: line => lines.push(line) });
    log.info('Ready');
    log.info({ event: 'server.started', port: 3000 }, 'Server started');
    log.info('Operation %s', 'secret');
    log.error({ operation: 'connect' }, 'Error %s', 'secret');
    expect(lines.join('')).not.to.include('secret');
    /** @type {LogRecord[]} */
    const records = lines.map(parseLog);
    expect(records[0].msg).to.equal('Ready');
    expect(records[1]).to.include({ event: 'server.started', port: 3000, msg: 'Server started' });
    expect(records.slice(2).map(record => record.msg)).to.deep.equal([
      'Unsupported log arguments', 'Unsupported log arguments',
    ]);
  });

  it('removes sensitive structured fields from activity logs', () => {
    /** @type {string[]} */
    const logs = [];
    const log = createLogger('info', { write: line => logs.push(line) });
    log.info({
      userId: 7,
      password: 'secret',
      DB_PASSWORD: 'secret',
      privateKey: 'secret',
      user: { password_hash: 'secret', token: 'secret' },
      Authorization: 'secret',
      Cookie: 'secret',
      context: { user: { password: 'secret', passwordHash: 'secret', DB_PASSWORD: 'secret' } },
      events: [{ context: { aUThoRization: 'secret', token: 'secret', PRIVATE_KEY: 'secret' } }],
      operation: { nested: { cookie: 'secret' } },
    }, 'example');
    expect(parseLog(logs[0]).userId).to.equal(7);
    expect(logs[0]).not.to.include('secret');
  });
});

describe('AppError', () => {
  it('rejects invalid constructor arguments', () => {
    for (const status of [200, 302, 499, 600, 409.5, '409', null]) {
      expect(() => new AppError(status, 'CONFLICT')).to.throw(RangeError);
    }
    for (const code of [undefined, null, 1, '', 'raw details', '1BAD', 'A'.repeat(65)]) {
      expect(() => new AppError(409, code)).to.throw(TypeError);
    }
  });

  it('prevents reassignment and redefinition of validated properties', () => {
    const error = new AppError(409, 'CONFLICT');
    expect(() => { error.status = 200; }).to.throw(TypeError);
    expect(() => { error.code = 'secret'; }).to.throw(TypeError);
    expect(() => Object.defineProperty(error, 'status', { value: 302 })).to.throw(TypeError);
  });
});

describe('HTTP logging and error handling', () => {
  /** @type {LogRecord[]} */
  const logs = [];
  /** @type {import('node:http').Server} */
  let server;
  /** @type {string} */
  let url;

  before(async () => {
    const routes = Router();
    routes.use(json());
    routes.post('/activity', /**
     * @param {import('express').Request<{}, unknown, {password?: string}>} req
     * @param {import('express').Response} res
     * @returns {void}
     */ (req, res) => {
      req.log.info({
        event: 'request.processed',
        userId: 42,
        body: req.body,
        context: { user: req.body },
        events: [{ context: { Authorization: req.headers.authorization, Cookie: req.headers.cookie } }],
      }, 'Activity recorded');
      res.json({ requestId: req.id, parsed: Boolean(req.body.password) });
    });
    routes.get('/bindings', (req, res) => {
      req.log.setBindings({ Cookie: 'secret', context: { token: 'secret' } });
      req.log.info('Request');
      const child = req.log.child({ userId: 9, user: { passwordHash: 'secret' } });
      child.error('Child');
      const nested = child.child({ events: [{ authorization: 'secret' }], noteId: 4 });
      nested.setBindings({ key: { privateKey: 'secret' }, requestId: 'secret' });
      nested.info({ event: 'request.processed' }, 'Nested');
      res.json({ id: req.id });
    });
    routes.get('/mutated', () => {
      const error = new AppError(409, 'CONFLICT');
      Reflect.set(error, 'status', 200);
      Reflect.set(error, 'code', 'secret details');
      throw error;
    });
    routes.get('/forged', () => {
      throw Object.assign(Object.create(AppError.prototype), { status: 302, code: 'secret' });
    });
    routes.get('/invalid-code', () => {
      throw new AppError(409, 'secret details');
    });
    routes.get('/metadata', (req, res) => {
      req.log.info({ res: { statusCode: 204 } }, 'Partial metadata');
      req.log.info({ req: null, res: { req: { route: { path: 'secret' } } } }, 'Invalid metadata');
      res.sendStatus(204);
    });
    routes.get('/unexpected-status', () => {
      throw Object.assign(new TypeError('secret'), { status: 401 });
    });
    routes.get('/unexpected-status-code', () => {
      throw Object.assign(new Error('secret'), { statusCode: 503 });
    });
    routes.get('/invalid/:status', req => {
      throw new AppError(Number(req.params.status), 'INVALID');
    });
    routes.post('/conflict/:id', (req, res) => {
      res.cookie('session', 'secret-cookie');
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS');
    });
    routes.get('/failure', async () => {
      try {
        throw new Error('secret-database-password');
      } catch (error) {
        throw error;
      }
    });
    routes.get('/partial', (req, res) => {
      res.write('partial');
      throw new Error('secret-after-headers');
    });

    const logger = createLogger('info', { write: line => logs.push(parseLog(line)) });
    server = createApp(logger, routes).listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected a TCP listener');
      url = 'http://127.0.0.1:' + address.port;
    } catch (error) {
      throw error;
    }
  });

  beforeEach(() => { logs.length = 0; });
  after(() => new Promise(resolve => server.close(resolve)));

  it('correlates a parsed activity request with exactly one completion log', async () => {
    try {
      const response = await fetch(url + '/activity?token=secret', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer secret',
          Cookie: 'session=secret',
        },
        body: JSON.stringify({ password: 'secret', nested: [{ token: 'secret' }] }),
      });
      const requestId = response.headers.get('x-request-id');
      expect(await response.json()).to.deep.equal({ requestId, parsed: true });
      expect(logs).to.have.length(2);
      expect(logs[0]).to.include({ event: 'request.processed', userId: 42 });
      expect(logs[1].res).to.include({ route: '/activity', statusCode: 200 });
      for (const log of logs) expect(log.req?.requestId).to.equal(requestId);
      expect(JSON.stringify(logs)).not.to.include('secret');
    } catch (error) {
      throw error;
    }
  });

  it('protects request bindings while preserving correlation and one completion', async () => {
    try {
      const response = await fetch(url + '/bindings');
      /** @type {{id: string}} */
      const { id } = await response.json();
      expect(id).to.be.a('string');
      expect(id).to.equal(response.headers.get('x-request-id'));
      expect(logs).to.have.length(4);
      for (const log of logs) expect(log.req?.requestId).to.equal(id);
      expect(logs[1]).to.include({ level: 50, userId: 9 });
      expect(logs[2]).to.include({ userId: 9, noteId: 4, event: 'request.processed' });
      expect(logs.filter(log => log.res)).to.have.length(1);
      expect(logs[3].res?.statusCode).to.equal(200);
      expect(JSON.stringify(logs)).not.to.include('secret');
    } catch (error) {
      throw error;
    }
  });

  it('keeps the original 409 response and warning after attempted mutation', async () => {
    try {
      const response = await fetch(url + '/mutated');
      expect(response.status).to.equal(409);
      expect(await response.json()).to.deep.equal({
        error: { code: 'CONFLICT', message: 'Conflict', requestId: response.headers.get('x-request-id') },
      });
      expect(logs).to.have.length(1);
      expect(logs[0].level).to.equal(40);
      expect(logs[0].res).to.include({ statusCode: 409, errorCode: 'CONFLICT' });
      expect(JSON.stringify(logs)).not.to.include('secret');
    } catch (error) {
      throw error;
    }
  });

  it('ignores malformed HTTP metadata without interrupting a request', async () => {
    try {
      const response = await fetch(url + '/metadata');
      expect(response.status).to.equal(204);
      expect(logs).to.have.length(3);
      expect(logs[0]).not.to.have.property('res');
      expect(JSON.stringify(logs)).not.to.include('secret');
    } catch (error) {
      throw error;
    }
  });

  const invalidErrors = [
    '/forged', '/invalid-code',
    '/unexpected-status', '/unexpected-status-code', '/invalid/200', '/invalid/302', '/invalid/499',
  ];
  for (const path of invalidErrors) {
    it(`returns a sanitized 500 for ${path}`, async () => {
      try {
        const response = await fetch(url + path);
        expect(response.status).to.equal(500);
        expect(await response.json()).to.deep.equal({
          error: {
            code: 'SERVER_ERROR',
            message: 'Internal Server Error',
            requestId: response.headers.get('x-request-id'),
          },
        });
        expect(logs).to.have.length(1);
        expect(logs[0].res?.category).to.equal('unexpected');
        expect(logs[0].level).to.equal(50);
        expect(JSON.stringify(logs)).not.to.include('secret');
      } catch (error) {
        throw error;
      }
    });
  }

  it('preserves a known status and excludes sensitive input and response headers', async () => {
    try {
      const response = await fetch(url + '/conflict/secret-path?token=secret-query', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer secret-token',
          Cookie: 'session=secret-cookie',
          'X-Request-Id': 'secret-client-id',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: 'secret-body' }),
      });
      const requestId = response.headers.get('x-request-id');
      expect(requestId).to.match(/^[a-f0-9-]{36}$/);
      expect(response.status).to.equal(409);
      expect(await response.json()).to.deep.equal({
        error: { code: 'EMAIL_ALREADY_EXISTS', message: 'Conflict', requestId },
      });
      expect(logs).to.have.length(1);
      expect(logs[0].req).to.deep.equal({ method: 'POST', requestId });
      expect(logs[0].res).to.include({
        route: '/conflict/:id', category: 'operational', errorCode: 'EMAIL_ALREADY_EXISTS',
      });
      expect(logs[0].level).to.equal(40);
      expect(JSON.stringify(logs)).not.to.include('secret');
    } catch (error) {
      throw error;
    }
  });

  it('correlates a rejected async handler with one sanitized error log', async () => {
    try {
      const response = await fetch(url + '/failure');
      const requestId = response.headers.get('x-request-id');
      expect(response.status).to.equal(500);
      expect(await response.json()).to.deep.equal({
        error: { code: 'SERVER_ERROR', message: 'Internal Server Error', requestId },
      });
      expect(logs).to.have.length(1);
      expect(logs[0].level).to.equal(50);
      expect(logs[0].req?.requestId).to.equal(requestId);
      expect(logs[0].res).to.include({ statusCode: 500, errorCode: 'SERVER_ERROR' });
      expect(JSON.stringify(logs)).not.to.include('secret');
    } catch (error) {
      throw error;
    }
  });

  it('returns a consistent 404 without reflecting the unknown URL', async () => {
    try {
      const ids = new Set();
      for (let i = 0; i < 2; i++) {
        const response = await fetch(url + '/secret-unknown');
        const requestId = response.headers.get('x-request-id');
        ids.add(requestId);
        expect(response.status).to.equal(404);
        expect(await response.json()).to.deep.equal({
          error: { code: 'REQUEST_ERROR', message: 'Not Found', requestId },
        });
      }
      expect(ids.size).to.equal(2);
      expect(logs).to.have.length(2);
      expect(JSON.stringify(logs)).not.to.include('secret');
    } catch (error) {
      throw error;
    }
  });

  for (const [status, level] of [[200, 40], [503, 50]]) {
    it(`logs an incomplete HTTP ${status} once at level ${level}`, async () => {
      const routes = Router();
      /** @type {Promise<unknown[]> | undefined} */
      let closed;
      routes.get('/stream', (req, res) => {
        closed = once(res, 'close');
        res.status(status).write('first chunk');
      });
      const log = createLogger('info', { write: line => logs.push(parseLog(line)) });
      const streamServer = createApp(log, routes).listen(0, '127.0.0.1');
      try {
        await once(streamServer, 'listening');
        const address = streamServer.address();
        if (!address || typeof address === 'string') throw new Error('Expected a TCP listener');
        const request = get(`http://127.0.0.1:${address.port}/stream`);
        const [response] = await once(request, 'response');
        if (!(response instanceof IncomingMessage)) throw new Error('Expected an HTTP response');
        if (!closed) throw new Error('Stream close listener was not registered');
        response.destroy();
        await closed;
        expect(logs).to.have.length(1);
        expect(logs[0].level).to.equal(level);
        expect(logs[0].res).to.include({ statusCode: status, errorCode: 'REQUEST_ABORTED' });
      } catch (error) {
        throw error;
      } finally {
        streamServer.closeAllConnections();
        await new Promise(resolve => streamServer.close(resolve));
      }
    });
  }

  it('closes a partial response without sending another body', async () => {
    let interrupted = false;
    try {
      const response = await fetch(url + '/partial');
      await response.text();
    } catch (error) {
      expect(error).to.be.instanceOf(TypeError);
      interrupted = true;
    }
    expect(interrupted).to.equal(true);
    expect(logs).to.have.length(1);
    expect(logs[0].res?.errorCode).to.equal('RESPONSE_FAILED');
    expect(JSON.stringify(logs)).not.to.include('secret');
  });
});
