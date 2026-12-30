import { createDatabasePool } from '../src/config/database.js';

let pool;
try {
  pool = createDatabasePool();
  await pool.execute('SELECT id, name, email, password_hash, created_at, updated_at FROM users LIMIT 0');
  await pool.execute('SELECT id, user_id, title, content, created_at, updated_at FROM notes LIMIT 0');

  const [emailIndexes] = await pool.execute(`
    SELECT INDEX_NAME
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND NON_UNIQUE = 0
    GROUP BY INDEX_NAME
    HAVING COUNT(*) = 1 AND MAX(COLUMN_NAME) = 'email' AND MAX(SUB_PART) IS NULL
  `);

  const [ownerKeys] = await pool.execute(`
    SELECT CONSTRAINT_NAME
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notes'
      AND REFERENCED_TABLE_NAME IS NOT NULL
    GROUP BY CONSTRAINT_NAME
    HAVING COUNT(*) = 1 AND MAX(COLUMN_NAME) = 'user_id'
      AND MAX(REFERENCED_TABLE_SCHEMA) = DATABASE()
      AND MAX(REFERENCED_TABLE_NAME) = 'users' AND MAX(REFERENCED_COLUMN_NAME) = 'id'
  `);

  if (!emailIndexes.length || !ownerKeys.length) {
    if (!emailIndexes.length) console.error('Missing unique index on users.email.');
    if (!ownerKeys.length) console.error('Missing foreign key from notes.user_id to users.id.');
    process.exitCode = 1;
  } else {
    console.log('MySQL connected. Expected columns, email uniqueness and note ownership key verified.');
  }
} catch (error) {
  const message = pool
    ? `MySQL check failed (${error.code ?? 'unknown error'}). Check the server, credentials and schema.`
    : error.message;
  console.error(message);
  process.exitCode = 1;
} finally {
  await pool?.end();
}
