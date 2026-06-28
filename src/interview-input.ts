import type { ProcessInterviewInput } from './workflows';

/**
 * Build the pipeline input for an interview. The S3 locations are derived
 * deterministically from the interview id, so this is the single source of
 * truth shared by the client (new runs) and the retry CLI (resumed runs).
 */
export function buildInterviewInput(interviewId: string): ProcessInterviewInput {
  return {
    interview_id: interviewId,
    media_url: `s3://interviews/${interviewId}/source.mp4`,
    audio_export_url: `s3://interviews/${interviewId}/audio.mp3`,
    transcript_export_url: `s3://interviews/${interviewId}/transcript.json`,
    ai_export_url: `s3://interviews/${interviewId}/ai.json`,
  };
}
