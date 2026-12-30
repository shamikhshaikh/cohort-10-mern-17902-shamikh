import { expect } from 'chai';
import { databaseConfig } from '../src/config/database.js';

describe('Database configuration', () => {
  const env = {
    DB_HOST: 'localhost',
    DB_PORT: '3307',
    DB_USER: 'test_user',
    DB_PASSWORD: 'test-only',
    DB_NAME: 'test_db',
  };

  it('maps environment variables to MySQL connection options', () => {
    expect(databaseConfig(env)).to.deep.equal({
      host: 'localhost',
      port: 3307,
      user: 'test_user',
      password: 'test-only',
      database: 'test_db',
    });
  });

  it('identifies a missing setting without printing credentials', () => {
    expect(() => databaseConfig({ ...env, DB_NAME: '' }))
      .to.throw(/^Missing database setting: DB_NAME$/);
  });

  it('rejects invalid ports', () => {
    for (const port of ['0', '65536', '3.5', 'abc']) {
      expect(() => databaseConfig({ ...env, DB_PORT: port })).to.throw('DB_PORT');
    }
  });
});
