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

## Set up MySQL locally

Use MySQL 8.4 with the MySQL command-line client. From `backend`, copy
`.env.example` to `.env` if needed. Set `DB_HOST`, `DB_PORT`, `DB_USER`,
`DB_PASSWORD` and `DB_NAME`. Use a dedicated local account with a nonempty
password. Keep the password in the ignored `.env` file.

For the example database name, run these statements as a local administrator
in the MySQL client. Create the account first if it does not already exist.

```sql
CREATE DATABASE IF NOT EXISTS notes_app CHARACTER SET utf8mb4;
GRANT SELECT, INSERT, UPDATE, DELETE ON notes_app.* TO 'notes_app'@'localhost';
```

From `backend`, load the schema with an account that can create tables and
foreign keys. Replace the connection details below if yours differ.

```sh
mysql -h 127.0.0.1 -P 3306 -u root -p notes_app < database/schema.sql
npm run db:check
```

Running the SQL again creates missing tables and preserves existing rows.
It does not migrate existing tables. The check uses the application account
to verify both tables and their columns without reading any rows.

If MySQL reports `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` on a fresh login, set
`DB_SERVER_PUBLIC_KEY` in `.env` to the trusted local MySQL server's public
key (the contents of `public_key.pem`, enclosed in double quotes including
the PEM header, line breaks and footer). Never use the private key.
This setup is for local development.

The HTTP health endpoint and `npm test` run independently of MySQL.
