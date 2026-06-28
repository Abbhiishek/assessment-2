// Activity: post-transcription AI processing — summary, action items, scoring.
//
// Downloads the transcript, runs an LLM over it, and stores the structured AI
// output. MASKED — no real S3 download or model inference happens.

import { log } from '@temporalio/activity';
import { trackActivity } from './track';

export interface AiProcessingInput {
  /** S3 URL of the transcript to analyze (output of transcribe). */
  transcript_url: string;
  /** S3 URL where the AI output (JSON) should be written. */
  export_url: string;
  interview_id: string;
}

export interface AiProcessingResult {
  /** S3 URL of the stored AI output. */
  ai_output_url: string;
  interview_id: string;
  /** Short preview of the generated summary. */
  summary_preview: string;
}

export async function aiProcessing(input: AiProcessingInput): Promise<AiProcessingResult> {
  const { transcript_url, export_url, interview_id } = input;
  return trackActivity(interview_id, 'ai_processing', async () => {
    log.info('aiProcessing: start', { interview_id, transcript_url, export_url });

    // ── Stage 1: Download the transcript from S3 ───────────────────────────
    // Pseudo-code (masked):
    //   const localTranscript = `/tmp/${interview_id}/transcript.json`;
    //   await s3.send(new GetObjectCommand({ Bucket, Key: keyOf(transcript_url) }))
    //     -> stream Body to localTranscript
    log.info('aiProcessing: [1/3] downloading transcript from S3', { transcript_url });
    await simulate('download-transcript', 400);

    // ── Stage 2: Run the LLM over the transcript ───────────────────────────
    // Pseudo-code (masked):
    //   const ai = await llm.complete({
    //     model: 'claude-opus-4-8',
    //     prompt: summarizeAndScorePrompt(transcript),
    //   });
    //   const output = { summary: ai.summary, action_items: ai.items, score: ai.score };
    log.info('aiProcessing: [2/3] running AI analysis', { interview_id });
    await simulate('ai-analyze', 1200);
    const summary = `AI summary for interview ${interview_id} (masked).`;

    // ── Stage 3: Upload the AI output to S3 ────────────────────────────────
    // Pseudo-code (masked):
    //   await s3.send(new PutObjectCommand({
    //     Bucket, Key: keyOf(export_url), Body: JSON.stringify(output),
    //     ContentType: 'application/json',
    //   }));
    log.info('aiProcessing: [3/3] uploading AI output to S3', { export_url });
    await simulate('upload-ai-output', 400);

    log.info('aiProcessing: done', { interview_id, ai_output_url: export_url });
    return { ai_output_url: export_url, interview_id, summary_preview: summary.slice(0, 80) };
  });
}

/** Stand-in for real I/O while the integration is masked. */
function simulate(step: string, ms: number): Promise<void> {
  log.debug(`aiProcessing: simulating "${step}" (${ms}ms)`);
  return new Promise((resolve) => setTimeout(resolve, ms));
}
