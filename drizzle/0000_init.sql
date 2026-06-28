CREATE TABLE IF NOT EXISTS interview_workflow_state (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Stable business identifier. One workflow state per interview.
  interview_id UUID NOT NULL,

  -- Temporal / orchestration metadata.
  workflow_id TEXT,
  workflow_run_id TEXT,

  -- Stable key used for idempotency across retries.
  idempotency_key TEXT NOT NULL,

  -- High-level user-facing state.
  state TEXT NOT NULL,

  -- Current internal step, for example: download, convert_mp3, transcribe, ai_processing.
  current_activity TEXT,

  -- Per-activity execution state.
  activities JSONB NOT NULL DEFAULT '{}'::jsonb,

  -- Retry and debugging metadata.
  run_count INTEGER NOT NULL DEFAULT 0,
  last_error JSONB,

  -- Completion metadata.
  successful_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT interview_workflow_state_interview_id_unique UNIQUE (interview_id),
  CONSTRAINT interview_workflow_state_idempotency_key_unique UNIQUE (idempotency_key)
);

CREATE INDEX IF NOT EXISTS interview_workflow_state_state_idx
  ON interview_workflow_state (state);

CREATE INDEX IF NOT EXISTS interview_workflow_state_updated_at_idx
  ON interview_workflow_state (updated_at);

CREATE INDEX IF NOT EXISTS interview_workflow_state_activities_gin_idx
  ON interview_workflow_state USING GIN (activities);
