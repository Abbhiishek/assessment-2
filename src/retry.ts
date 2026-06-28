// CLI: re-run a previously-failed interview workflow.
//
//   npm run retry -- <interview_id> [--reset]
//
// It looks up the interview's persisted state, then starts a fresh workflow
// execution for the same interview. Because completed steps are preserved in
// Postgres, the run RESUMES — already-succeeded activities are skipped and the
// failed step is re-attempted. Pass --reset to re-run every step from scratch.

import { Connection, Client } from '@temporalio/client';
import { loadClientConnectConfig } from '@temporalio/envconfig';
import { processInterview } from './workflows';
import { buildInterviewInput } from './interview-input';
import * as store from './db/state-store';
import { closeDb } from './db/client';

async function main() {
  const args = process.argv.slice(2);
  const interviewId = args.find((a) => !a.startsWith('--'));
  const reset = args.includes('--reset');
  const force = reset || args.includes('--force');

  if (!interviewId) {
    console.error('Usage: npm run retry -- <interview_id> [--reset]');
    const failed = await store.listFailedInterviews();
    if (failed.length) {
      console.error('\nFailed interviews you can retry:');
      for (const f of failed) {
        console.error(`  ${f.interviewId}  (failed step: ${f.currentActivity ?? '?'}, updated ${f.updatedAt.toISOString()})`);
      }
    } else {
      console.error('\nNo failed interviews found.');
    }
    await closeDb();
    process.exit(1);
  }

  const row = await store.getInterviewState(interviewId);
  if (!row) {
    console.error(`No workflow state found for interview ${interviewId}. Nothing to retry.`);
    await closeDb();
    process.exit(1);
  }
  if (row.state !== 'FAILED' && !force) {
    console.error(
      `Interview ${interviewId} is in state ${row.state}, not FAILED. Use --force to retry anyway.`,
    );
    await closeDb();
    process.exit(1);
  }

  const input = buildInterviewInput(interviewId);
  input.force_reprocess = reset;

  // New workflow id per attempt so it doesn't collide with the closed run.
  // Base on the stable interview id (not the prior run's id) to avoid chaining.
  const workflowId = `interview-${interviewId}-retry-${row.runCount + 1}`;

  console.log(`Retrying interview ${interviewId}`);
  console.log(`  previous state: ${row.state}  failed step: ${row.currentActivity ?? 'unknown'}  run #${row.runCount}`);
  console.log(`  mode: ${reset ? 'full reprocess (--reset)' : 'resume — completed steps will be skipped'}`);
  console.log(`  workflowId: ${workflowId}`);

  const config = loadClientConnectConfig();
  const connection = await Connection.connect(config.connectionOptions);
  const client = new Client({ connection });
  try {
    const handle = await client.workflow.start(processInterview, {
      taskQueue: 'hello-world',
      args: [input],
      workflowId,
    });
    console.log(`Started ${handle.workflowId}; waiting for result...`);
    const result = await handle.result();
    console.log('Completed:', result);
  } finally {
    await connection.close();
    await closeDb();
  }
}

main().catch(async (err) => {
  console.error(err);
  await closeDb().catch(() => {});
  process.exit(1);
});
