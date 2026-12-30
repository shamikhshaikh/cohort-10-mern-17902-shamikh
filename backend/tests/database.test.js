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

  for (const key of Object.keys(env)) {
    it(`rejects missing or blank ${key} without exposing credentials`, () => {
      for (const value of [undefined, '', '  \t ']) {
        expect(() => databaseConfig({ ...env, [key]: value }))
          .to.throw(new RegExp(`^Missing database setting: ${key}$`));
      }
    });
  }

  it('accepts both port boundaries', () => {
    for (const port of [1, 65535]) {
      expect(databaseConfig({ ...env, DB_PORT: String(port) }).port).to.equal(port);
    }
  });

  it('rejects invalid ports without exposing credentials', () => {
    for (const port of ['0', '-1', '65536', '3.5', 'abc', '1e3']) {
      expect(() => databaseConfig({ ...env, DB_PORT: port }))
        .to.throw(/^DB_PORT must be an integer between 1 and 65535$/);
    }
  });

  it('preserves spaces and special characters in a password', () => {
    const password = '  test#only!  ';
    expect(databaseConfig({ ...env, DB_PASSWORD: password }).password).to.equal(password);
  });

  it('includes a supplied server public key unchanged', () => {
    const key = 'line one\nline two\n';
    expect(databaseConfig({ ...env, DB_SERVER_PUBLIC_KEY: key }).serverPublicKey).to.equal(key);
  });

  it('omits the server public key when absent or blank', () => {
    for (const key of [undefined, '', '   ']) {
      expect(databaseConfig({ ...env, DB_SERVER_PUBLIC_KEY: key })).not.to.have.property('serverPublicKey');
    }
  });
});
