import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { expect } from 'chai';

describe('Server startup', () => {
  it('exits with an error instead of reporting success when the port is occupied', async () => {
    const listener = createServer().listen(0);

    try {
      await once(listener, 'listening');
      const address = listener.address();
      if (!address || typeof address === 'string') throw new Error('Expected a TCP listener');
      const port = String(address.port);
      const result = spawnSync(process.execPath, ['src/server.js'], {
        env: { ...process.env, PORT: port },
        encoding: 'utf8',
        timeout: 3000,
      });

      expect(result.status).to.equal(1);
      expect(result.stderr).to.include('EADDRINUSE').and.include(port);
      expect(result.stderr).not.to.include('Notes API listening');
      expect(result.stdout).not.to.include('Notes API listening');
    } finally {
      listener.close();
    }
  });
});
