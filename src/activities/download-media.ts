// Activity: download the source video from S3 to a staging location.
//
// Decoupled from extraction/upload so that a download failure (network, missing
// object) retries independently of the ffmpeg work. MASKED — no real S3 call.

import { log } from '@temporalio/activity';
import { trackActivity } from './track';

export interface DownloadMediaInput {
  /** S3 URL of the source video (e.g. s3://bucket/interviews/<id>/source.mp4). */
  media_url: string;
  /** Business identifier for the interview being processed. */
  interview_id: string;
}

export interface DownloadMediaOutput {
  /** Location of the downloaded media (staging/tmp), consumed by extractMp3. */
  tmp_media_url: string;
  interview_id: string;
}

export async function downloadMedia(input: DownloadMediaInput): Promise<DownloadMediaOutput> {
  const { media_url, interview_id } = input;
  return trackActivity(interview_id, 'download', async () => {
    log.info('downloadMedia: start', { interview_id, media_url });

    // ── Download the source .mp4 from S3 to a staging path ─────────────────
    // Pseudo-code (masked):
    //   const tmpMedia = `/tmp/${interview_id}/source.mp4`;
    //   await s3.send(new GetObjectCommand({ Bucket, Key: keyOf(media_url) }))
    //     -> stream Body to tmpMedia
    const tmp_media_url = `/tmp/${interview_id}/source.mp4`;
    log.info('downloadMedia: downloading source media from S3', { media_url, tmp_media_url });
    await simulate('download-mp4', 400);

    log.info('downloadMedia: done', { interview_id, tmp_media_url });
    return { tmp_media_url, interview_id };
  });
}

/** Stand-in for real I/O while the integration is masked. */
function simulate(step: string, ms: number): Promise<void> {
  log.debug(`downloadMedia: simulating "${step}" (${ms}ms)`);
  return new Promise((resolve) => setTimeout(resolve, ms));
}
