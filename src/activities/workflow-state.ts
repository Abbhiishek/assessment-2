// Activities that persist the *high-level* interview workflow state to Postgres
// (via Drizzle). Per-activity execution records live in the business activities
// themselves (see track.ts); these manage the user-facing `state` column and
// the row lifecycle.
//
// They run in the Worker process (which can reach the DB); the Workflow calls
// them so persistence stays out of the deterministic Workflow code.

import { log } from '@temporalio/activity';
import type { ActivityError, WorkflowState } from '../db/schema';
import * as store from '../db/state-store';

export interface InitWorkflowStateInput {
  interview_id: string;
  workflow_id: string;
  workflow_run_id: string;
  idempotency_key: string;
  state: WorkflowState;
  /** When true, wipe prior per-activity state so every step re-runs. */
  reset?: boolean;
}

export async function initWorkflowState(input: InitWorkflowStateInput): Promise<void> {
  log.info('state: init', { interview_id: input.interview_id, state: input.state, reset: !!input.reset });
  await store.initWorkflowState({
    interviewId: input.interview_id,
    workflowId: input.workflow_id,
    workflowRunId: input.workflow_run_id,
    idempotencyKey: input.idempotency_key,
    state: input.state,
    reset: input.reset,
  });
}

export async function setWorkflowState(input: { interview_id: string; state: WorkflowState }): Promise<void> {
  log.info('state: set', input);
  await store.setWorkflowState(input.interview_id, input.state);
}

export async function markWorkflowSucceeded(input: { interview_id: string }): Promise<void> {
  log.info('state: READY', input);
  await store.markWorkflowSucceeded(input.interview_id);
}

export async function markWorkflowFailed(input: {
  interview_id: string;
  error: Omit<ActivityError, 'occurred_at'>;
}): Promise<void> {
  log.warn('state: FAILED', { interview_id: input.interview_id, type: input.error.type });
  const error: ActivityError = { ...input.error, occurred_at: new Date().toISOString() };
  await store.markWorkflowFailed(input.interview_id, error);
}
