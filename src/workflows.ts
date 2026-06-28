import {
  proxyActivities,
  workflowInfo,
  ApplicationFailure,
  ActivityFailure,
} from '@temporalio/workflow';
// Only import the activity *types* — the implementations run in the Worker, not
// inside the Workflow sandbox.
import type * as activities from './activities';
import type { ActivityError } from './db/schema';

// Business activities (download / extract / transcribe). Each self-records its
// per-activity execution state to Postgres (see activities/track.ts). Durable:
// if the Worker crashes, the Workflow resumes from the last completed Activity.
const { downloadMedia, extractMp3, transcribe, aiProcessing } = proxyActivities<typeof activities>({
  startToCloseTimeout: '5 minutes',
  retry: {
    maximumAttempts: 3,
  },
});

// State-persistence activities (write the high-level `state` to Postgres). On a
// separate proxy so DB writes get their own, snappier timeout/retry policy.
const { initWorkflowState, setWorkflowState, markWorkflowSucceeded, markWorkflowFailed } =
  proxyActivities<typeof activities>({
    startToCloseTimeout: '30 seconds',
    retry: {
      maximumAttempts: 5,
    },
  });

export interface ProcessInterviewInput {
  /** Stable business UUID for the interview (one workflow-state row per value). */
  interview_id: string;
  /** S3 URL of the source .mp4. */
  media_url: string;
  /** S3 URL to write the extracted .mp3 to. */
  audio_export_url: string;
  /** S3 URL to write the transcript to. */
  transcript_export_url: string;
  /** S3 URL to write the AI output to. */
  ai_export_url: string;
  /** Idempotency key; defaults to the interview_id when omitted. */
  idempotency_key?: string;
  /** Force a full reprocess: re-run every step even if it already succeeded. */
  force_reprocess?: boolean;
}

export interface ProcessInterviewOutput {
  interview_id: string;
  audio_url: string;
  transcript_url: string;
  transcript_preview: string;
  ai_output_url: string;
  summary_preview: string;
}

/**
 * End-to-end interview media pipeline. The high-level `state` column tracks
 * user-facing progress; the `activities` JSONB tracks per-step execution.
 *
 *   state: DOWNLOADING -> CONVERTING -> TRANSCRIBING -> TRANSCRIBED
 *          -> AI_PROCESSING -> READY    (or FAILED at any point)
 *   steps: download (download)  extractMp3 (convert_mp3)
 *          transcribe (transcribe)  aiProcessing (ai_processing)
 *
 * Upstream UPLOADING / UPLOADED states are owned by the upload path, not this
 * workflow.
 */
export async function processInterview(
  input: ProcessInterviewInput,
): Promise<ProcessInterviewOutput> {
  const { interview_id } = input;
  const info = workflowInfo();

  // Create / reset the row for this run (state starts at DOWNLOADING).
  await initWorkflowState({
    interview_id,
    workflow_id: info.workflowId,
    workflow_run_id: info.runId,
    idempotency_key: input.idempotency_key ?? interview_id,
    state: 'DOWNLOADING',
    reset: input.force_reprocess,
  });

  try {
    // Stage 1 — DOWNLOADING: download the source video to staging.
    const downloaded = await downloadMedia({ media_url: input.media_url, interview_id });

    // Stage 2 — CONVERTING: extract audio and upload the mp3.
    await setWorkflowState({ interview_id, state: 'CONVERTING' });
    const audio = await extractMp3({
      tmp_media_url: downloaded.tmp_media_url,
      audioExportUrl: input.audio_export_url,
      interview_id,
    });

    // Stage 3 — TRANSCRIBING: transcribe the extracted audio.
    await setWorkflowState({ interview_id, state: 'TRANSCRIBING' });
    const transcript = await transcribe({
      audio_url: audio.audio_url,
      export_url: input.transcript_export_url,
      interview_id,
    });

    await setWorkflowState({ interview_id, state: 'TRANSCRIBED' });

    // Stage 4 — AI_PROCESSING: summarize / analyze the transcript.
    await setWorkflowState({ interview_id, state: 'AI_PROCESSING' });
    const ai = await aiProcessing({
      transcript_url: transcript.transcript_url,
      export_url: input.ai_export_url,
      interview_id,
    });

    await markWorkflowSucceeded({ interview_id }); // -> READY

    return {
      interview_id,
      audio_url: audio.audio_url,
      transcript_url: transcript.transcript_url,
      transcript_preview: transcript.preview,
      ai_output_url: ai.ai_output_url,
      summary_preview: ai.summary_preview,
    };
  } catch (err) {
    // The failing step already recorded its own activity error; flip the
    // high-level state to FAILED and copy a summary into last_error.
    await markWorkflowFailed({ interview_id, error: describeError(err) });
    throw err;
  }
}

/**
 * Summarize a thrown value into the error shape stored in `last_error`, WITHOUT
 * `occurred_at` (set by the activity — `Date` is non-deterministic in Workflows).
 */
function describeError(err: unknown): Omit<ActivityError, 'occurred_at'> {
  let e: unknown = err;
  if (e instanceof ActivityFailure && e.cause) e = e.cause;
  if (e instanceof ApplicationFailure) {
    return { type: e.type ?? e.name, message: e.message, retryable: !e.nonRetryable };
  }
  if (e instanceof Error) {
    return { type: e.name, message: e.message, retryable: true };
  }
  return { type: 'UnknownError', message: String(e), retryable: true };
}
