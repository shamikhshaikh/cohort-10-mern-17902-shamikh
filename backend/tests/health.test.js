import { once } from 'node:events';
import { expect } from 'chai';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';

describe('GET /api/health', () => {
  it('returns a healthy JSON response', async () => {
    /** @type {Array<{
     *   req: import('../src/middleware/http-logger.js').RequestLog,
     *   res: import('../src/middleware/http-logger.js').ResponseLog,
     *   responseTime: number
     * }>} */
    const logs = [];
    const app = createApp(createLogger('info', { write: line => logs.push(JSON.parse(line)) }));
    const server = app.listen(0, '127.0.0.1');

    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected a TCP listener');
      const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
      expect(response.status).to.equal(200);
      expect(response.headers.get('content-type')).to.include('application/json');
      expect(await response.json()).to.deep.equal({ status: 'ok' });
      expect(logs).to.have.length(1);
      expect(logs[0].req).to.deep.equal({
        method: 'GET',
        requestId: response.headers.get('x-request-id'),
      });
      expect(logs[0].res).to.deep.equal({ statusCode: 200, route: '/api/health' });
      expect(logs[0].responseTime).to.be.at.least(0);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });
});
