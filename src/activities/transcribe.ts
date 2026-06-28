// Activity: download the extracted audio, run an AI transcription model, and
// store the resulting transcript.
//
// This is a MASKED implementation — no real S3 download or AI inference happens.
// Each step is pseudo-code + a simulated delay so the stages are observable.

import { log } from '@temporalio/activity';
import { trackActivity } from './track';

export interface TranscribeOptions {
  /** S3 URL of the mp3 to transcribe (output of processMedia). */
  audio_url: string;
  /** S3 URL where the transcript (e.g. JSON/VTT) should be written. */
  export_url: string;
  interview_id: string;
}

export interface TranscribeResult {
  /** S3 URL of the stored transcript. */
  transcript_url: string;
  interview_id: string;
  /** Short preview of the transcript text (full text lives at transcript_url). */
  preview: string;
}

export async function transcribe(options: TranscribeOptions): Promise<TranscribeResult> {
  const { audio_url, export_url, interview_id } = options;
  return trackActivity(interview_id, 'transcribe', async () => {
    log.info('transcribe: start', { interview_id, audio_url, export_url });

    // ── Stage 1: Download the mp3 from S3 ──────────────────────────────────
    // Pseudo-code (masked):
    //   const localMp3 = `/tmp/${interview_id}/audio.mp3`;
    //   await s3.send(new GetObjectCommand({ Bucket, Key: keyOf(audio_url) }))
    //     -> stream Body to localMp3
    log.info('transcribe: [1/3] downloading audio from S3', { audio_url });
    const localMp3 = `/tmp/${interview_id}/audio.mp3`;
    await simulate('download-mp3', 400);

    // ── Stage 2: Run the AI transcription model ────────────────────────────
    // Pseudo-code (masked):
    //   const result = await ai.transcribe({ file: localMp3, model: 'whisper-1' });
    //   const text = result.text;
    log.info('transcribe: [2/3] running AI transcription', { localMp3 });
    await simulate('ai-transcribe', 1000);
    const text = `Transcript for interview ${interview_id} (masked).`;

    // ── Stage 3: Upload the transcript to S3 ───────────────────────────────
    // Pseudo-code (masked):
    //   await s3.send(new PutObjectCommand({
    //     Bucket, Key: keyOf(export_url), Body: JSON.stringify({ text }),
    //     ContentType: 'application/json',
    //   }));
    log.info('transcribe: [3/3] uploading transcript to S3', { export_url });
    await simulate('upload-transcript', 400);

    log.info('transcribe: done', { interview_id, transcript_url: export_url });
    return { transcript_url: export_url, interview_id, preview: text.slice(0, 80) };
  });
}

/** Stand-in for real I/O while the integration is masked. */
function simulate(step: string, ms: number): Promise<void> {
  log.debug(`transcribe: simulating "${step}" (${ms}ms)`);
  return new Promise((resolve) => setTimeout(resolve, ms));
}
