import { collectRepository } from '../src/github.mjs';
import { auditSnapshot } from '../src/audit.mjs';
import { markdownReport } from '../src/export.mjs';
try {
  const snapshot = await collectRepository(process.argv[2], { progress: message => console.error(message) });
  const report = auditSnapshot(snapshot);
  console.log(process.argv.includes('--json') ? JSON.stringify(report, null, 2) : markdownReport(report));
} catch (error) { console.error(error.message); process.exitCode = 1; }
