# Submission write-up

## Key decisions made

- **Dockerized Temporal instead of the local Temporal CLI.** I first tried
  running Temporal directly with the Temporal CLI (`temporal server start-dev`)
  on Windows, but ran into a lot of errors getting the environment/ENV wiring to
  connect cleanly to the Windows environment. Rather than fight that, I moved the
  whole stack into `docker-compose` — Temporal Server, the Web UI, the
  admin-tools container, and PostgreSQL all run as containers. This gave me a
  reproducible, self-contained setup that doesn't depend on a fragile local
  Temporal install, and it keeps the state store (Postgres) and the orchestrator
  in one declarative place.
- **A separate Postgres projection table for workflow state.** I added an
  `interview_workflow_state` table as a first-class, queryable view of pipeline
  progress. Temporal already persists everything internally, but its history is
  awkward to query from outside; this table gives product and an API/other
  services a clean way to query each interview's task state and execution
  history directly.
- **Two-tier state — a flat `state` plus an `activities` JSONB.** The flat
  `state` column is the simple, user-facing value a UI shows (DOWNLOADING,
  CONVERTING, …, READY/FAILED). The `activities` JSONB is the derived, richer
  layer — per-step status, attempt counts, timings, results, and errors — meant
  for developers, metrics, and debugging. Keeping both in one row means the UI
  contract stays small while engineers still get full detail.
- **One activity per step, each with its own retry boundary.** I split the
  pipeline into separate activities (`download → convert_mp3 → transcribe →
  ai_processing`) to keep it modular and to isolate failures. A network failure
  on `download` shouldn't force the CPU-heavy ffmpeg extraction to re-run — so
  `download` retries on its own (up to 3 attempts) before the pipeline moves on
  to the ffmpeg/mp3 conversion step. Each step fails, retries, and resumes
  independently.
- **`interview_id` as the single business key.** Unique constraints on
  `interview_id` and `idempotency_key` enforce one row per interview, and S3
  paths are derived deterministically from the id so the client and retry CLI
  always agree on locations.

## What I didn't build and why

- **Real S3 / ffmpeg / transcription / LLM integration.** Masked with simulated
  delays. The assessment is about orchestration and state handling; wiring real
  SDKs would add credentials and infra without exercising the interesting logic.
  The pseudo-code in each activity shows exactly where the real calls go.
- **HTTP API / UI.** Runs are driven by CLI scripts (`workflow`, `retry`). An
  API would just be a thin trigger over `client.workflow.start` plus reads of the
  state table — straightforward to add, not needed to demonstrate the design.
- **The upload path.** `UPLOADING` / `UPLOADED` states exist in the enum but are
  owned by whatever ingests the source video; this workflow starts at
  `DOWNLOADING`.
- **Automated retry of failures.** Retry is a manual CLI today. A scheduled
  sweeper over `FAILED` rows is easy to add (`listFailedInterviews` already
  exists) but I left the policy open pending SLA expectations.
- **Usage tracking / auditing / billing.** I didn't add the basic usage-tracking
  and auditing layer. That would live in a separate table capturing *who* ran
  *which* task, and which interview belongs to which organization — so we could
  attribute usage and pull per-org billing data. It's straightforward to add, but
  I left it out given the extra complexity for this exercise.
- **Cancelling a task / workflow.** There's no way to cancel an in-flight run
  yet. Reading status is already covered — an interview's state is queryable
  directly through Drizzle (`getInterviewState`, or the `npm run db:studio`
  browser) and can be surfaced to users/the frontend from there — but *issuing* a
  cancel would need a Temporal client call (`handle.cancel()` / `terminate()`)
  wired into a CLI or API, which I didn't build.

## Assumptions I made

- One interview = one workflow execution = one state row; `interview_id` is a
  stable UUID supplied by the caller and is the canonical business key.
- Steps are strictly **sequential** — no fan-out / parallelism is needed.
- Activities are **idempotent / safe to re-run**: re-uploading writes to the same
  deterministic S3 key, so a retried step overwrites rather than duplicates.

## Open questions / things I'd clarify with the team

- **Is the Postgres state projection actually consumed elsewhere**, or is
  Temporal's own visibility enough? It's duplicated state we have to keep in sync,
  so it's only worth it if real consumers (UI/API/analytics) need it.
- **Should retry be automated** (cron/sweeper over `FAILED`) rather than manual,
  and what's the SLA / max-attempt / backoff policy before we give up and alert?
- **Concurrency guarantees:** can two executions for the same interview ever run
  at once? Today we rely on caller discipline + the unique constraint.
- **Error taxonomy:** which failures should be *non-retryable* (bad input, missing
  source object) vs transient (network, throttling)? That should drive
  `nonRetryable` and the user-facing messaging.
