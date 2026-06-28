import { desc, eq, sql } from 'drizzle-orm';
import { db } from './client';
import {
  interviewWorkflowState,
  type ActivityError,
  type ActivityRunState,
  type ActivityStates,
  type InterviewWorkflowState,
  type WorkflowState,
} from './schema';

/** The fixed set of pipeline steps, in order, used to pre-seed `activities`. */
export const PIPELINE_ACTIVITIES = ['download', 'convert_mp3', 'transcribe', 'ai_processing'] as const;

function pendingState(): ActivityRunState {
  return { status: 'pending', started_at: null, completed_at: null, attempts: 0, result: null, error: null };
}

function seedActivities(): ActivityStates {
  return Object.fromEntries(PIPELINE_ACTIVITIES.map((a) => [a, pendingState()]));
}

export interface InitStateInput {
  interviewId: string;
  workflowId: string;
  workflowRunId: string;
  idempotencyKey: string;
  state: WorkflowState;
  /**
   * When true, wipe prior per-activity state so every step re-runs (full
   * reprocess). When false (default), preserve completed steps so a re-run
   * resumes — already-succeeded activities are skipped. See checkActivityStatus.
   */
  reset?: boolean;
}

/**
 * Create the workflow-state row for an interview, or — on a re-run of the same
 * interview — reopen it and bump `run_count`. Idempotent on `interview_id`.
 * The first run pre-seeds every pipeline step as `pending`; a re-run preserves
 * completed steps (unless `reset` is set) so the pipeline can resume.
 */
export async function initWorkflowState(input: InitStateInput): Promise<InterviewWorkflowState> {
  const seeded = seedActivities();
  const [row] = await db
    .insert(interviewWorkflowState)
    .values({
      interviewId: input.interviewId,
      workflowId: input.workflowId,
      workflowRunId: input.workflowRunId,
      idempotencyKey: input.idempotencyKey,
      state: input.state,
      activities: seeded,
      runCount: 1,
    })
    .onConflictDoUpdate({
      target: interviewWorkflowState.interviewId,
      set: {
        workflowId: input.workflowId,
        workflowRunId: input.workflowRunId,
        state: input.state,
        currentActivity: null,
        // Preserve completed steps on a re-run; only wipe when explicitly asked.
        ...(input.reset ? { activities: seeded } : {}),
        runCount: sql`${interviewWorkflowState.runCount} + 1`, // increment the run count
        lastError: null,
        failedAt: null,
        successfulAt: null,
        updatedAt: sql`now()`,
      },
    })
    .returning();
  return row;
}

/** Set the high-level, user-facing state. */
export async function setWorkflowState(interviewId: string, state: WorkflowState): Promise<void> {
  await db
    .update(interviewWorkflowState)
    .set({ state, updatedAt: sql`now()` })
    .where(eq(interviewWorkflowState.interviewId, interviewId));
}

export async function markWorkflowSucceeded(interviewId: string): Promise<void> {
  await db
    .update(interviewWorkflowState)
    .set({
      state: 'READY',
      currentActivity: null,
      successfulAt: sql`now()`,
      updatedAt: sql`now()`,
    })
    .where(eq(interviewWorkflowState.interviewId, interviewId));
}

export async function markWorkflowFailed(interviewId: string, error: ActivityError): Promise<void> {
  await db
    .update(interviewWorkflowState)
    .set({
      state: 'FAILED',
      lastError: error,
      failedAt: sql`now()`,
      updatedAt: sql`now()`,
    })
    .where(eq(interviewWorkflowState.interviewId, interviewId));
}

// ─── Per-activity transitions ───────────────────────────────────────────────
// Read-modify-write under a row lock so we can preserve `started_at` across
// retries while merging a single activity's slot in the JSONB map.

async function patchActivity(
  interviewId: string,
  activity: string,
  mutate: (prev: ActivityRunState | undefined) => ActivityRunState,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ activities: interviewWorkflowState.activities })
      .from(interviewWorkflowState)
      .where(eq(interviewWorkflowState.interviewId, interviewId))
      .for('update');

    const activities: ActivityStates = { ...(row?.activities ?? {}) };
    activities[activity] = mutate(activities[activity]);

    await tx
      .update(interviewWorkflowState)
      .set({ activities, currentActivity: activity, updatedAt: sql`now()` })
      .where(eq(interviewWorkflowState.interviewId, interviewId));
  });
}

export async function startActivity(interviewId: string, activity: string, attempts: number): Promise<void> {
  const now = new Date().toISOString();
  await patchActivity(interviewId, activity, (prev) => ({
    status: 'running',
    started_at: prev?.started_at ?? now, // preserve the first attempt's start time
    completed_at: null,
    attempts,
    result: null,
    error: null,
  }));
}

export async function succeedActivity(
  interviewId: string,
  activity: string,
  attempts: number,
  result: unknown,
): Promise<void> {
  const now = new Date().toISOString();
  await patchActivity(interviewId, activity, (prev) => ({
    status: 'succeeded',
    started_at: prev?.started_at ?? now,
    completed_at: now,
    attempts,
    result,
    error: null,
  }));
}

export async function failActivity(
  interviewId: string,
  activity: string,
  attempts: number,
  error: ActivityError,
): Promise<void> {
  const now = new Date().toISOString();
  await patchActivity(interviewId, activity, (prev) => ({
    status: 'failed',
    started_at: prev?.started_at ?? now,
    completed_at: null,
    attempts,
    result: null,
    error,
  }));
}

/** Fetch the full workflow-state row for an interview (or undefined). */
export async function getInterviewState(
  interviewId: string,
): Promise<InterviewWorkflowState | undefined> {
  const [row] = await db
    .select()
    .from(interviewWorkflowState)
    .where(eq(interviewWorkflowState.interviewId, interviewId))
    .limit(1);
  return row;
}

/** List interviews currently in the FAILED state, most recently updated first. */
export async function listFailedInterviews(): Promise<
  Pick<InterviewWorkflowState, 'interviewId' | 'workflowId' | 'currentActivity' | 'updatedAt'>[]
> {
  return db
    .select({
      interviewId: interviewWorkflowState.interviewId,
      workflowId: interviewWorkflowState.workflowId,
      currentActivity: interviewWorkflowState.currentActivity,
      updatedAt: interviewWorkflowState.updatedAt,
    })
    .from(interviewWorkflowState)
    .where(eq(interviewWorkflowState.state, 'FAILED'))
    .orderBy(desc(interviewWorkflowState.updatedAt));
}

/**
 * Read a single activity's recorded run-state from the interview's row, or
 * `undefined` if the row or that activity slot doesn't exist yet. Used to decide
 * whether a step still needs to run (skip when it already `succeeded`).
 */
export async function checkActivityStatus(
  interviewId: string,
  activity: string,
): Promise<ActivityRunState | undefined> {
  const [row] = await db
    .select({ activities: interviewWorkflowState.activities })
    .from(interviewWorkflowState)
    .where(eq(interviewWorkflowState.interviewId, interviewId))
    .limit(1);
  return row?.activities?.[activity];
}
