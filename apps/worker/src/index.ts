import { claimNextJob, finishJob, store } from '@animora/db/store';
import { runPipeline } from '@animora/core/pipeline';
import { renderJob } from '@animora/core/render-job';

const report = (videoId: string) => async (stage: string, pct: number) => {
  await store.patch(videoId, { stage, pct });
};

async function handle(jobId: string, kind: string, videoId: string): Promise<void> {
  try {
    if (kind === 'script') {
      await runPipeline({ videoId, store, report: report(videoId) });
    } else if (kind === 'render') {
      await renderJob({ videoId, store, report: report(videoId) });
    } else {
      throw new Error(`unknown job kind: ${kind}`);
    }
    finishJob(jobId);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await store.patch(videoId, { status: 'failed', stage: 'failed', error: message.slice(0, 800) });
    finishJob(jobId, message);
    console.error(`[job ${jobId}] failed: ${message}`);
  }
}

async function main() {
  const once = process.argv.includes('--once');
  console.log('worker listening (poll every 1500ms)');
  do {
    const job = claimNextJob();
    if (!job) {
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    console.log(`[job ${job.id}] ${job.kind} for video ${job.videoId}`);
    await handle(job.id, job.kind, job.videoId);
  } while (!once);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
