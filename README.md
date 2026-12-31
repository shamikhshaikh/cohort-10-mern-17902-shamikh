# cohort-10-mern-17902-shamikh
Cohort 10 — MERN (NodeJS+ReactJS) assignment for Shamikh Shaikh

## Run the backend

Use Node.js 22.12 or newer and npm. From the repository root, run

```sh
cd backend
npm ci
npm start
```

The server defaults to port 3000. To change it, copy `.env.example` to
`.env` inside `backend` and edit `PORT` before starting the server.

In another terminal, run `curl -i http://localhost:3000/api/health`
using your configured port. Expect HTTP 200 and `{"status":"ok"}`.
This checks the HTTP server only. No database is required yet.

Run `npm test` from `backend` to run the Mocha and Chai tests.
They start their own server on an available local port.

## Logging and HTTP errors

The server writes Pino JSON to stderr in development and production.
Set `LOG_LEVEL` in `backend/.env` to `trace`, `debug`, `info`, `warn`, `error`
or `fatal`. Missing or unknown values default to `info`. Higher thresholds
suppress lower levels, including successful requests and startup at `warn`.

Each request gets a server-generated UUID in `X-Request-Id` and `req.id`.
One completion record includes the method, registered route (or `unmatched`),
status, duration in milliseconds and request ID. It excludes raw URLs,
headers, bodies and exception details. Errors use the same ID in the response:

```json
{"error":{"code":"REQUEST_ERROR","message":"Not Found","requestId":"<request ID>"}}
```

Express 5 forwards rejected route promises to the error handler. Set a numeric
`status` on an expected error. The handler uses standard HTTP messages and
defaults to 500. If output has already started it closes the response.

For future activity events, use `req.log.info` after a successful operation.
Use a fixed event name and only internal user and note IDs as applicable.
Never pass credentials, raw errors, request objects or note text into messages
or metadata. Field redaction cannot protect arbitrary text.

## Set up MySQL locally

Use MySQL 8.4 with the MySQL command-line client. From `backend`, copy
`.env.example` to `.env` if needed. Set `DB_HOST`, `DB_PORT`, `DB_USER`,
`DB_PASSWORD` and `DB_NAME`. Use a dedicated local account with a nonempty
password. Keep the password in the ignored `.env` file.

Both `npm start` and `npm run db:check` use Node’s built-in
`--env-file-if-exists=.env` parser. Replace the blank `DB_PASSWORD=` line
in `backend/.env`. An unquoted `#` starts a comment and cuts off the rest
of the password. Unquoted values also lose leading and trailing spaces.

- Prefer **single quotes**. They preserve spaces, `#`, double quotes and
  backslashes, including the two literal characters `\n`.
- If the password contains an apostrophe, use **backticks** if available.
  They also preserve literal `\n`. Use **double quotes** only if the password
  contains neither `"` nor literal `\n`. Double quotes turn `\n` into a line
  break. All three quoted forms can span lines for an actual newline.
- Choose a delimiter absent from the password. Node stops at the first
  matching delimiter, even after a backslash. Do not double backslashes
  to escape them. If all three delimiters occur, or an apostrophe and a
  backtick occur with literal `\n`, no quoted form preserves the value.
  If quoting is also required (for example, because of `#`), choose a
  different password.

Examples (use only one line and substitute your own password):

```ini
DB_PASSWORD='My#StrongPassword'
DB_PASSWORD='  path\notes  '
DB_PASSWORD=`Sam's"Notes"#1`
DB_PASSWORD="Sam's`Notes#1"
```

These quoting rules apply only to `.env`. For the SQL example below,
choose a password without apostrophes or backslashes to avoid SQL escaping.

In the MySQL client, sign in as a local administrator and run
`SELECT @@GLOBAL.partial_revokes;` before choosing the grant below.

- If the result is **0** (default), use the SQL as written. In a database-level
  grant, `_` normally matches one character. Escaping it prevents the grant
  from also matching names like `notesXapp`.
- If the result is **1**, replace the entire `ON` line with
  ``ON `notes_app`.*`` (no backslash). MySQL treats the underscore literally
  in this mode. Leave the server setting unchanged.

Replace the password
placeholder below with a strong local password before running the SQL.
Use the same password for `DB_PASSWORD` in `backend/.env`. If the account
already exists, `CREATE USER IF NOT EXISTS` keeps its existing password.
Use `notes_app` for the application, never `root`.

```sql
CREATE DATABASE IF NOT EXISTS notes_app CHARACTER SET utf8mb4;
CREATE USER IF NOT EXISTS 'notes_app'@'localhost'
  IDENTIFIED BY '<replace-with-a-strong-local-password>';
GRANT SELECT, INSERT, UPDATE, DELETE
ON `notes\_app`.*
TO 'notes_app'@'localhost';
```

If you used the earlier
unescaped grant, check `SHOW GRANTS FOR 'notes_app'@'localhost';` as an
administrator. Adding a narrower grant does not remove an existing broader one.

From `backend`, load the schema with an account that can create tables and
foreign keys. Replace the connection details below if yours differ.

```sh
mysql -h 127.0.0.1 -P 3306 -u root -p notes_app < database/schema.sql
npm run db:check
```

Running the SQL again creates missing tables and preserves existing rows.
It does not migrate existing tables. The check uses the application account
to verify the expected columns, a unique index on `users.email` and the
foreign key from `notes.user_id` to `users.id` without reading application rows.

If MySQL reports `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` on a fresh login, set
`DB_SERVER_PUBLIC_KEY` in `.env` to the trusted local MySQL server's public
key (the contents of `public_key.pem`, enclosed in double quotes including
the PEM header, line breaks and footer). Never use the private key.
This setup is for local development.

The HTTP health endpoint and `npm test` run independently of MySQL.
