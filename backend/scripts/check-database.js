import { createDatabasePool } from '../src/config/database.js';

let pool;
try {
  pool = createDatabasePool();
  await pool.execute('SELECT id, name, email, password_hash, created_at, updated_at FROM users LIMIT 0');
  await pool.execute('SELECT id, user_id, title, content, created_at, updated_at FROM notes LIMIT 0');
  console.log('MySQL connected. Users and notes columns are accessible.');
} catch (error) {
  const message = pool
    ? `MySQL check failed (${error.code ?? 'unknown error'}). Check the server, credentials and schema.`
    : error.message;
  console.error(message);
  process.exitCode = 1;
} finally {
  await pool?.end();
}
