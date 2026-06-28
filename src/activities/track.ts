// Helper used *inside* business activities to record their own per-activity
// execution state (status / attempts / timings / result / error) to Postgres.
//
// Runs in the Activity context, so it can read the real attempt number from
// `Context.current().info.attempt` — which the Workflow can't see across an
// Activity's automatic retries.

import { ApplicationFailure, Context, log } from '@temporalio/activity';
import type { ActivityError } from '../db/schema';
import * as store from '../db/state-store';

/**
 * Wrap an activity's body so its execution is recorded as
 * running -> succeeded, or running -> failed (then the error is rethrown so
 * Temporal's retry policy still applies).
 *
 * Before running, it checks the recorded state: if this activity already
 * `succeeded` for the interview (e.g. on a resumed re-run), the prior result is
 * returned without re-executing — i.e. "is this task still required?".
 *
 * @param interviewId business id (the row to update)
 * @param activity    slot key in the `activities` JSONB map (e.g. "convert_mp3")
 */
export async function trackActivity<T>(
  interviewId: string,
  activity: string,
  run: () => Promise<T>,
): Promise<T> {
  // Skip if this step is already done — no need to redo completed work.
  const prior = await store.checkActivityStatus(interviewId, activity);
  if (prior?.status === 'succeeded') {
    log.info('activity already succeeded — skipping', { interviewId, activity });
    return prior.result as T;
  }

  const attempt = Context.current().info.attempt;
  await store.startActivity(interviewId, activity, attempt);
  try {
    const result = await run();
    await store.succeedActivity(interviewId, activity, attempt, result);
    return result;
  } catch (err) {
    await store.failActivity(interviewId, activity, attempt, toActivityError(err));
    throw err;
  }
}

/** Normalize a thrown value into the typed `error` shape stored in the JSONB. */
export function toActivityError(err: unknown): ActivityError {
  const occurred_at = new Date().toISOString();
  if (err instanceof ApplicationFailure) {
    return {
      type: err.type ?? err.name,
      message: err.message,
      retryable: !err.nonRetryable,
      occurred_at,
    };
  }
  if (err instanceof Error) {
    return { type: err.name, message: err.message, retryable: true, occurred_at };
  }
  return { type: 'UnknownError', message: String(err), retryable: true, occurred_at };
}
