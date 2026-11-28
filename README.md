# Eshflow

[![CI](https://github.com/Ekemzzz/EshFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/Ekemzzz/EshFlow/actions/workflows/ci.yml)

A team workspace and project tracker: create workspaces, invite teammates, plan projects on a Kanban board, assign tasks, and watch progress in real time.

Built as a self-hostable monorepo — one Postgres-backed API, one React frontend, no third-party SaaS dependency.

---

## Features

**Workspaces & teams**

- Multiple workspaces per user, each with its own projects and members
- Four roles — `owner`, `admin`, `member`, `viewer` — enforced on the server for every request
- Email invitations with token links; role changes and owner handover

**Projects & Kanban board**

- Custom board columns with ordering
- Drag-and-drop task movement between columns, with optimistic updates and a move guard against stale drops
- Marking a column as _Done_ completes its tasks

**Tasks**

- Assignee, due date, priority, description, and status
- Comments with @-mentions, editable and deletable
- File attachments, stored on local disk or Cloudinary
- Milestones and per-project progress
- Archive and restore instead of hard deletes
- Board search and filtering by assignee, status, and priority (case-insensitive title match on the server)

**Dashboard & analytics**

- Period-over-period metrics, a task-status donut, a created-vs-completed trend, a week strip, and an upcoming-deadlines panel
- Activity feed with cursor pagination
- Reports scoped by date range and workspace
- Timezone-aware deadlines and notifications

**Real time**

- Board, activity, and notifications update live over WebSocket — a card another member moves appears without a refresh

**Security**

- Argon2 password hashing
- Short-lived access tokens (Bearer) with rotating refresh tokens in `httpOnly` cookies
- CORS allowlist, trusted-origin middleware, Helmet headers, and per-route rate limits
- Workspace access is resolved through the membership row, so a non-member gets `404` rather than `403` — this prevents workspace IDs from being enumerated
- Input validation on every route with Zod

---

## Tech stack

| Layer      | Choice                                                           |
| ---------- | ---------------------------------------------------------------- |
| Frontend   | React 19, Vite 8, Tailwind CSS v4, React Router 7                |
| Forms      | react-hook-form with Zod resolvers                               |
| Data       | TanStack Query 5, Recharts 3                                     |
| Board      | dnd-kit                                                          |
| Real time  | Socket.IO                                                        |
| Backend    | Node.js, Express 5                                               |
| Database   | PostgreSQL ([Neon](https://neon.tech)) via Prisma                |
| Validation | Zod 4 on every route body, query, and param                      |
| Auth       | jsonwebtoken, argon2, cookie-parser                              |
| Security   | Helmet, CORS allowlist, express-rate-limit                       |
| Testing    | Vitest 5 + Testing Library, Node test runner, scripted API flows |
| Quality    | ESLint 10, Prettier                                              |

---

## Project layout

```
.
├── backend/
│   ├── prisma/            # schema + migrations
│   ├── scripts/           # end-to-end API flow verifiers
│   ├── src/
│   │   ├── config/        # env, database, logger
│   │   ├── controllers/   # HTTP route handlers
│   │   ├── lib/           # serializers, permissions, tokens
│   │   ├── middleware/    # auth, validation, rate limits, errors
│   │   ├── routes/        # Express routers
│   │   ├── services/      # business logic per domain
│   │   └── validation/    # Zod schemas
│   └── test/              # backend unit tests
└── frontend/
    └── src/
        ├── components/    # shared UI
        ├── features/      # domain services, providers, hooks
        ├── pages/         # routed screens
        └── lib/           # api client, utilities
```

---

## Prerequisites

- **Node.js 22.12 or newer** (declared in `engines`; developed on 24.x) and npm
- **A PostgreSQL database** — Neon is used here, but any managed Postgres instance works

---

## Getting started

### 1. Install dependencies

```bash
npm install
```

This installs both workspaces and generates the Prisma client.

### 2. Configure the backend

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env`:

| Variable             | Notes                                                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`               | API listen port, `5050` in development. `BACKEND_URL` and the frontend's `VITE_API_URL` must name the same port                                 |
| `DATABASE_URL`       | Pooled connection string from your database                                                                                                     |
| `DIRECT_URL`         | Direct (non-pooled) connection string, used for migrations                                                                                      |
| `JWT_ACCESS_SECRET`  | Random string, **32 characters minimum**                                                                                                        |
| `JWT_REFRESH_SECRET` | A _different_ random string, 32 characters minimum                                                                                              |
| `FRONTEND_URL`       | `http://localhost:5174` in development                                                                                                          |
| `BACKEND_URL`        | `http://localhost:5050` in development                                                                                                          |
| `EMAIL_PROVIDER`     | `disabled` (default) logs reset/verification links to the console instead of sending email; `resend` requires `RESEND_API_KEY` and `EMAIL_FROM` |
| `STORAGE_PROVIDER`   | `local` (default) writes to `UPLOAD_DIR`; `cloudinary` requires `CLOUDINARY_URL`                                                                |

Generate secrets locally with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> `.env` files are gitignored. Never commit real connection strings.

The remaining template variables — `NODE_ENV`, `HOST`, `LOG_LEVEL`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `RESEND_API_KEY`, `EMAIL_FROM`, `CLOUDINARY_URL` — ship with working development defaults, so you only edit the rows above.

### 3. Configure the frontend

```bash
cp frontend/.env.example frontend/.env
```

`VITE_API_URL` defaults to `http://localhost:5050/api/v1`.

### 4. Create the database schema

```bash
npm run prisma:migrate --workspace @eshflow/backend
```

Or, when a pooled connection is the only reachable endpoint:

```bash
npm run prisma:migrate:pooled --workspace @eshflow/backend
```

### 5. Run it

```bash
npm run dev
```

| Service      | URL                                       |
| ------------ | ----------------------------------------- |
| Frontend     | http://localhost:5174                     |
| API          | http://localhost:5050/api/v1              |
| Health check | http://localhost:5050/api/v1/health/ready |

The frontend port is pinned with `strictPort`. If another Vite server already holds `5174`, the dev script exits rather than silently moving to the next port — close the other server or free the port.

The backend listens on `PORT`, which every env template and the config validator default set to `5050`. If you change it, update `BACKEND_URL` in `backend/.env` and `VITE_API_URL` in `frontend/.env` to match, or the frontend will call a port nothing is listening on.

---

## Scripts

Run from the repository root:

| Command                 | Description                       |
| ----------------------- | --------------------------------- |
| `npm run dev`           | Backend and frontend together     |
| `npm run dev:backend`   | API only, with reload on change   |
| `npm run dev:frontend`  | Frontend only                     |
| `npm run build`         | Production build of the frontend  |
| `npm run lint`          | ESLint across both workspaces     |
| `npm run test`          | Unit tests across both workspaces |
| `npm run check`         | Lint + format check + build       |
| `npm run format`        | Apply Prettier                    |
| `npm run prisma:studio` | Browse the database visually      |

---

## Testing

**Unit tests**

```bash
npm run test                              # both workspaces
npm run test --workspace @eshflow/frontend # Vitest + Testing Library
npm run test --workspace @eshflow/backend  # Node test runner
```

**End-to-end API flows**

These run against a live server and walk a full user story through the real HTTP API — register, verify, create a workspace, invite, accept, build a board, assign, comment, complete — then assert the dashboard and activity reflect it:

```bash
npm run dev:backend                        # server must be running

npm run test:journey-flow   --workspace @eshflow/backend
npm run test:security-flow  --workspace @eshflow/backend
npm run test:board-flow     --workspace @eshflow/backend
npm run test:reports-flow   --workspace @eshflow/backend
```

Each verifier creates its own throwaway accounts, so they're safe to run repeatedly against a development database.

---

## API overview

All routes are prefixed with `/api/v1`. Tasks and milestones are nested inside their project, and projects inside their workspace.

| Area          | Routes                                                                                                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Health        | `GET /health/live`, `GET /health/ready`                                                                                                                                                                       |
| Auth          | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/logout-all`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/forgot-password`, `/auth/reset-password`; `GET /auth/me` |
| Profile       | `GET` and `PATCH /users/me`                                                                                                                                                                                   |
| Workspaces    | `GET` and `POST /workspaces`; `GET` and `PATCH /workspaces/:id`; `GET /workspaces/:id/dashboard`, `/calendar`, `/reports`, `/activity`                                                                        |
| Members       | `GET /workspaces/:id/members/:userId/tasks`; `PATCH` and `DELETE /workspaces/:id/members/:userId`; `POST /workspaces/:id/transfer-ownership`                                                                  |
| Invitations   | `GET` and `POST /workspaces/:id/invitations`; `POST .../invitations/:invitationId/resend`; `DELETE .../invitations/:invitationId`; `POST /invitations/preview` (public), `POST /invitations/accept`           |
| Projects      | `GET` and `POST /workspaces/:id/projects`; `GET`, `PATCH`, `DELETE /workspaces/:id/projects/:projectId`; `POST .../projects/:projectId/archive`, `.../restore`                                                |
| Milestones    | `GET` and `POST /workspaces/:id/projects/:projectId/milestones`; `PATCH` and `DELETE .../milestones/:milestoneId`                                                                                             |
| Tasks         | `GET` and `POST .../projects/:projectId/tasks`; `GET`, `PATCH`, `DELETE /tasks/:taskId`; `POST .../tasks/:taskId/move`, `.../archive`, `.../restore`                                                          |
| Comments      | `GET` and `POST .../tasks/:taskId/comments`; `PATCH` and `DELETE .../comments/:commentId`                                                                                                                     |
| Attachments   | `GET` and `POST .../tasks/:taskId/attachments`; `GET .../attachments/:attachmentId/file`; `DELETE .../attachments/:attachmentId`                                                                              |
| Notifications | `GET /notifications`; `POST /notifications/read-all`, `POST /notifications/:notificationId/read`                                                                                                              |

Every workspace-scoped route resolves the caller's membership row first and scopes the query by that resolved workspace ID — client-supplied IDs are never trusted on their own.

---

## Notes for production

- Set `NODE_ENV=production`, `EMAIL_PROVIDER=resend`, and `STORAGE_PROVIDER=cloudinary` — the config validator refuses `disabled` email outside development
- `PORT` is read from the environment and defaults to `5050`; on a host that assigns the port dynamically, set `PORT` to the injected value rather than editing the committed template
- Replace both JWT secrets with values independent of any development secret
- `staging` and `production` each need their own database branch
- Serve the built `frontend/dist` behind any static host and point `VITE_API_URL` at the deployed API origin
- Add a `Dockerfile` / `compose.yml` if you want a single-command deploy — that isn't part of this repository yet

---

## License

Released under the [MIT License](LICENSE).
