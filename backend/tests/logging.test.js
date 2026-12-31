import { once } from 'node:events';
import { expect } from 'chai';
import { Router } from 'express';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';

describe('Application logger', () => {
  it('defaults to info and filters messages at the configured threshold', () => {
    const cases = [
      ['', ['info', 'error']],
      ['error', ['error']],
      ['debug', ['debug', 'info', 'error']],
    ];
    for (const [level, expected] of cases) {
      const messages = [];
      const log = createLogger(level, { write: line => messages.push(JSON.parse(line).msg) });
      log.debug('debug');
      log.info('info');
      log.error('error');
      expect(messages).to.deep.equal(expected);
    }
  });

  it('does not copy raw exceptions into messages or stacks', () => {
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

  it('removes sensitive structured fields from activity logs', () => {
    const logs = [];
    const log = createLogger('info', { write: line => logs.push(line) });
    log.info({
      userId: 7,
      password: 'secret',
      DB_PASSWORD: 'secret',
      privateKey: 'secret',
      user: { password_hash: 'secret', token: 'secret' },
    }, 'example');
    expect(JSON.parse(logs[0]).userId).to.equal(7);
    expect(logs[0]).not.to.include('secret');
  });
});

describe('HTTP logging and error handling', () => {
  const logs = [];
  let server;
  let url;

  before(async () => {
    const routes = Router();
    routes.post('/conflict/:id', (req, res) => {
      res.cookie('session', 'secret-cookie');
      throw Object.assign(new Error('secret-detail'), { status: 409 });
    });
    routes.get('/failure', async () => {
      throw new Error('secret-database-password');
    });
    routes.get('/partial', (req, res) => {
      res.write('partial');
      throw new Error('secret-after-headers');
    });

    const logger = createLogger('info', { write: line => logs.push(JSON.parse(line)) });
    server = createApp(logger, routes).listen(0, '127.0.0.1');
    await once(server, 'listening');
    url = 'http://127.0.0.1:' + server.address().port;
  });

  beforeEach(() => { logs.length = 0; });
  after(() => new Promise(resolve => server.close(resolve)));

  it('preserves a known status and excludes sensitive input and response headers', async () => {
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
      error: { code: 'REQUEST_ERROR', message: 'Conflict', requestId },
    });
    expect(logs).to.have.length(1);
    expect(logs[0].req).to.deep.equal({ method: 'POST', requestId });
    expect(logs[0].res.route).to.equal('/conflict/:id');
    expect(logs[0].level).to.equal(40);
    expect(JSON.stringify(logs)).not.to.include('secret');
  });

  it('correlates a rejected async handler with one sanitized error log', async () => {
    const response = await fetch(url + '/failure');
    const requestId = response.headers.get('x-request-id');
    expect(response.status).to.equal(500);
    expect(await response.json()).to.deep.equal({
      error: { code: 'SERVER_ERROR', message: 'Internal Server Error', requestId },
    });
    expect(logs).to.have.length(1);
    expect(logs[0].level).to.equal(50);
    expect(logs[0].req.requestId).to.equal(requestId);
    expect(logs[0].res).to.include({ statusCode: 500, errorCode: 'SERVER_ERROR' });
    expect(JSON.stringify(logs)).not.to.include('secret');
  });

  it('returns a consistent 404 without reflecting the unknown URL', async () => {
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
  });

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
    expect(logs[0].res.errorCode).to.equal('RESPONSE_FAILED');
    expect(JSON.stringify(logs)).not.to.include('secret');
  });
});
