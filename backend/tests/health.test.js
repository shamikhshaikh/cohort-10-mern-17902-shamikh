import { once } from 'node:events';
import { expect } from 'chai';
import app from '../src/app.js';

describe('GET /api/health', () => {
  it('returns a healthy JSON response', async () => {
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
      expect(response.status).to.equal(200);
      expect(response.headers.get('content-type')).to.include('application/json');
      expect(await response.json()).to.deep.equal({ status: 'ok' });
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });
});
