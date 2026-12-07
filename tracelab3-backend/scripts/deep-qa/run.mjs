import { randomUUID } from 'node:crypto';
import { check, createSuite } from './http.mjs';
import { checkRoles } from './roles.mjs';

try {
  const suite = createSuite(process.env.INATRACE_QA_BASE);
  const password = process.env.INATRACE_QA_DEMO_PASSWORD;
  check(password?.length, 'INATRACE_QA_DEMO_PASSWORD is required');
  const mode = process.argv[2];
  check(mode === '--rbac-only' || mode === '--workflows', 'choose --rbac-only or --workflows');
  const runId = `QA-${randomUUID().slice(0, 8)}`;
  console.log(JSON.stringify({ schemaVersion: 1, runId, mode, origin: process.env.INATRACE_QA_BASE }));
  const actors = await checkRoles(suite, password);
  if (mode === '--workflows') {
    const { runWorkflows } = await import('./workflows.mjs');
    await runWorkflows(suite, actors, runId);
  }
  process.exitCode = suite.summary() ? 0 : 1;
} catch (error) {
  const reason = error instanceof Error &&
    /^(?:INATRACE_QA_(?:BASE|DEMO_PASSWORD)|choose --rbac)/.test(error.message) ?
    error.message : 'runner terminated before completion';
  console.error(JSON.stringify({ fatal: reason }));
  process.exitCode = 2;
}
