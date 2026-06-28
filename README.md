# Temporal + TypeScript + PostgreSQL

A Temporal Hello World application where the **Temporal Server persists all state
into a self-hosted PostgreSQL instance** (run via `docker-compose`), so the task
state lives in an external database that other services can also consume.

## Architecture

| Component               | Where                          | Port |
| ----------------------- | ------------------------------ | ---- |
| PostgreSQL (state store)| `postgres` service (Docker)    | 5432 |
| Temporal Server (gRPC)  | `temporal` service (Docker)    | 7233 |
| Temporal Web UI         | `temporal-ui` service (Docker) | 8080 |
| Worker + Client         | Node.js on the host            | —    |

On first boot the `temporalio/auto-setup` image creates and migrates two
databases inside PostgreSQL: `temporal` (cluster state) and
`temporal_visibility` (list/search). Your own `app_db` is left untouched.

## Prerequisites

- Docker + Docker Compose
- Node.js **20+** (`.nvmrc` pins the version)

## Running

1. Start PostgreSQL + Temporal + Web UI:

   ```bash
   docker compose up -d
   npm run db:migrate
   ```

   Wait until the `temporal` container is healthy, then open the Web UI at
   <http://localhost:8080>.

2. Install dependencies:

   ```bash
   npm install
   ```

3. Start the Worker (leave running):

   ```bash
   npm run start.watch
   ```

4. In another shell, run the Workflow Client:

   ```bash
   npm run workflow
   ```

5. Checkout db records through drizzle

  ```bash
  npm run db:studio
  ```

6. Grab an interview id which got failed and retry the workflow

   ```bash
   npm run retry
   ```

7. Retry the workflow for a specific interview id. extract_mp3.ts file at line 41 has a flag to toggle simulated failure.

   ```bash
   npm run retry -- <interview_id>
   ```
