import { claimNextJob, finishJob, recoverInterrupted, store } from '@animora/db/store';
import { runPipeline } from '@animora/core/pipeline';
import { renderJob } from '@animora/core/render-job';
import { startServer } from './http-api';

const report = (videoId: string) => async (stage: string, pct: number) => {
  await store.patch(videoId, { stage, pct, status: stage });
};

/**
 * The worker is the single writer in the system: it owns SQLite, serves the
 * local data API the web app talks to, and runs one pipeline at a time.
 */
async function main() {
  startServer();

  const recovered = recoverInterrupted();
  if (recovered.videos || recovered.jobs) {
    console.log(`recovered ${recovered.videos} interrupted video(s), requeued ${recovered.jobs} job(s)`);
  }

  const once = process.argv.includes('--once');
  console.log('worker queue listening (poll every 1500ms)');

  do {
    const job = claimNextJob();
    if (!job) {
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    console.log(`[job ${job.id}] ${job.kind} for video ${job.videoId}`);

    try {
      if (job.kind === 'script') await runPipeline({ videoId: job.videoId, store, report: report(job.videoId) });
      else if (job.kind === 'render') await renderJob({ videoId: job.videoId, store, report: report(job.videoId) });
      else throw new Error(`unknown job kind: ${job.kind}`);
      finishJob(job.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await store.patch(job.videoId, { status: 'failed', stage: 'failed', error: message.slice(0, 800) });
      finishJob(job.id, message);
      console.error(`[job ${job.id}] failed: ${message}`);
    }
  } while (!once);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
