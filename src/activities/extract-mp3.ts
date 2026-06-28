// Activity: extract audio from the downloaded media via ffmpeg, then upload the
// resulting mp3 to S3.
//
// Decoupled from the download step (see download-media.ts) so the CPU-heavy
// ffmpeg work retries independently. MASKED — no real ffmpeg or S3 calls.

import { log } from '@temporalio/activity';
import { trackActivity } from './track';

export interface ExtractMp3Input {
  /** Staging location of the downloaded media (output of downloadMedia). */
  tmp_media_url: string;
  /** S3 URL where the extracted mp3 should be written. */
  audioExportUrl: string;
  interview_id: string;
}

export interface ExtractMp3Output {
  /** S3 URL of the uploaded mp3 (the input for the transcribe activity). */
  audio_url: string;
  interview_id: string;
}

export async function extractMp3(input: ExtractMp3Input): Promise<ExtractMp3Output> {
  const { tmp_media_url, audioExportUrl, interview_id } = input;
  return trackActivity(interview_id, 'convert_mp3', async () => {
    log.info('extractMp3: start', { interview_id, tmp_media_url, audioExportUrl });

    // ── Stage 1: Extract audio to .mp3 with ffmpeg ─────────────────────────
    // Pseudo-code (masked):
    //   const localMp3 = `/tmp/${interview_id}/audio.mp3`;
    //   await exec(`ffmpeg -i ${tmp_media_url} -vn -ar 44100 -ac 2 -b:a 192k ${localMp3}`);
    //     -vn         drop the video stream
    //     -ar 44100   audio sample rate
    //     -ac 2       stereo
    //     -b:a 192k   audio bitrate
    log.info('extractMp3: [1/2] extracting mp3 via ffmpeg', { tmp_media_url });
    const localMp3 = `/tmp/${interview_id}/audio.mp3`;
    await simulate('ffmpeg-extract', 800);

    const make_this_fail = true; // toggle this to false to simulate success

    if (make_this_fail) {
      log.info('extractMp3: [1/2] simulated failure', { tmp_media_url });
      throw new Error('simulated failure');
    }

    // ── Stage 2: Upload the .mp3 to S3 ─────────────────────────────────────
    // Pseudo-code (masked):
    //   await s3.send(new PutObjectCommand({
    //     Bucket, Key: keyOf(audioExportUrl), Body: createReadStream(localMp3),
    //     ContentType: 'audio/mpeg',
    //   }));
    log.info('extractMp3: [2/2] uploading mp3 to S3', { audioExportUrl, localMp3 });
    await simulate('upload-mp3', 400);

    log.info('extractMp3: done', { interview_id, audio_url: audioExportUrl });
    return { audio_url: audioExportUrl, interview_id };
  });
}

/** Stand-in for real I/O while the integration is masked. */
function simulate(step: string, ms: number): Promise<void> {
  log.debug(`extractMp3: simulating "${step}" (${ms}ms)`);
  return new Promise((resolve) => setTimeout(resolve, ms));
}
