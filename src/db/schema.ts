import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  jsonb,
  integer,
  timestamp,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

/**
 * One workflow-state row per interview. Mirrors the `interview_workflow_state`
 * DDL — this is the canonical, query-friendly view of an interview's pipeline
 * progress, written from Activities while the Workflow runs.
 */
export const interviewWorkflowState = pgTable(
  'interview_workflow_state',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),

    // Stable business identifier. One workflow state per interview.
    interviewId: uuid('interview_id').notNull(),

    // Temporal / orchestration metadata.
    workflowId: text('workflow_id'),
    workflowRunId: text('workflow_run_id'),

    // Stable key used for idempotency across retries.
    idempotencyKey: text('idempotency_key').notNull(),

    // High-level, user-facing progress. One of WorkflowState.
    state: text('state').notNull().$type<WorkflowState>(),

    // Current internal step, e.g. download, convert_mp3, transcribe.
    currentActivity: text('current_activity'),

    // Per-activity execution state, keyed by activity name.
    activities: jsonb('activities')
      .notNull()
      .default(sql`'{}'::jsonb`)
      .$type<ActivityStates>(),

    // Retry and debugging metadata.
    runCount: integer('run_count').notNull().default(0),
    lastError: jsonb('last_error').$type<ActivityError | null>(),

    // Completion metadata.
    successfulAt: timestamp('successful_at', { withTimezone: true }),
    failedAt: timestamp('failed_at', { withTimezone: true }),

    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('interview_workflow_state_interview_id_unique').on(t.interviewId),
    uniqueIndex('interview_workflow_state_idempotency_key_unique').on(t.idempotencyKey),
    index('interview_workflow_state_state_idx').on(t.state),
    index('interview_workflow_state_updated_at_idx').on(t.updatedAt),
    index('interview_workflow_state_activities_gin_idx').using('gin', t.activities),
  ],
);

export type InterviewWorkflowState = typeof interviewWorkflowState.$inferSelect;
export type NewInterviewWorkflowState = typeof interviewWorkflowState.$inferInsert;

// ─── High-level, user-facing workflow state ─────────────────────────────────

export const WORKFLOW_STATES = [
  'UPLOADING',
  'UPLOADED',
  'DOWNLOADING',
  'CONVERTING',
  'TRANSCRIBING',
  'TRANSCRIBED',
  'AI_PROCESSING',
  'READY',
  'FAILED',
] as const;

export type WorkflowState = (typeof WORKFLOW_STATES)[number];

// ─── Per-activity execution state (the `activities` JSONB) ───────────────────

export const ACTIVITY_STATUSES = ['pending', 'running', 'succeeded', 'failed', 'skipped'] as const;

export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];

export interface ActivityError {
  type: string;
  message: string;
  retryable: boolean;
  occurred_at: string;
}

export interface ActivityRunState {
  status: ActivityStatus;
  started_at: string | null;
  completed_at: string | null;
  attempts: number;
  result: unknown | null;
  error: ActivityError | null;
}

/** The `activities` JSONB column: a map of activity name -> run state. */
export type ActivityStates = Record<string, ActivityRunState>;
