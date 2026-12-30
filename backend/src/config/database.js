import mysql from 'mysql2/promise';

export function databaseConfig(env) {
  for (const key of ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
    if (!env[key]?.trim()) {
      throw new Error(`Missing database setting: ${key}`);
    }
  }

  const port = Number(env.DB_PORT);
  if (!/^\d+$/.test(env.DB_PORT) || port < 1 || port > 65535) {
    throw new Error('DB_PORT must be an integer between 1 and 65535');
  }

  const config = {
    host: env.DB_HOST,
    port,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
  };

  if (env.DB_SERVER_PUBLIC_KEY?.trim()) {
    config.serverPublicKey = env.DB_SERVER_PUBLIC_KEY;
  }
  return config;
}

export function createDatabasePool() {
  return mysql.createPool(databaseConfig(process.env));
}
