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
