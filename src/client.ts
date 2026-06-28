import { Connection, Client } from '@temporalio/client';
import { loadClientConnectConfig } from '@temporalio/envconfig';
import { randomUUID } from 'crypto';
import { processInterview } from './workflows';
import { buildInterviewInput } from './interview-input';

async function run() {
  const config = loadClientConnectConfig();
  const connection = await Connection.connect(config.connectionOptions);
  const client = new Client({ connection });

  // interview_id is a UUID column in Postgres, so use a real UUID.
  // Override with INTERVIEW_ID to re-run the same interview (resume/skip demo);
  // WORKFLOW_ID lets a re-run use a fresh workflow id; FORCE_REPROCESS=1 forces
  // every step to run again.
  const interviewId = process.env.INTERVIEW_ID ?? randomUUID();
  const workflowId = process.env.WORKFLOW_ID ?? 'interview-' + interviewId;
  const forceReprocess = process.env.FORCE_REPROCESS === '1';

  const handle = await client.workflow.start(processInterview, {
    taskQueue: 'hello-world',
    args: [{ ...buildInterviewInput(interviewId), force_reprocess: forceReprocess }],
    workflowId,
  });
  console.log(`Started workflow ${handle.workflowId}`);

  // optional: wait for the result
  console.log(await handle.result());
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
