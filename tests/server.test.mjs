import test from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'node:http';
import { startServer } from './helpers/server.mjs';
import { registerCanvas } from '../src/canvas.mjs';
import { RUBRIC } from '../src/score.mjs';
import { READINESS_CHECKLIST } from '../src/readiness.mjs';

test('server protects report and actions with capability URL and same-origin checks', async t => {
  const server = await startServer({ demo: true }); t.after(() => server.close());
  const origin = new URL(server.url).origin;
  assert.equal((await fetch(`${origin}/api/state`)).status, 404);
  assert.equal((await fetch(`${server.url}api/state`)).status, 200);
  assert.equal((await fetch(`${server.url}api/demo`, { method: 'POST', headers: { Origin: 'https://evil.test', 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
  const response = await fetch(server.url);
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  const report = await (await fetch(`${server.url}api/export.json`)).json();
  assert.equal(report.demo, true);
  assert.ok(report.findings.length > 0);
  // fetch synthesizes Sec-Fetch-Mode: cors; use raw HTTP to model an iframe navigation.
  const navigationStatus = await new Promise((resolve, reject) => get(server.url, { headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'iframe', 'Sec-Fetch-Mode': 'navigate' } }, response => { response.resume(); resolve(response.statusCode); }).on('error', reject));
  assert.equal(navigationStatus, 200);
  assert.equal((await fetch(`${server.url}api/state`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
});
test('server rejects invalid URLs before starting work', async t => {
  let called = false;
  const server = await startServer({ collect: async () => { called = true; } }); t.after(() => server.close());
  const response = await fetch(`${server.url}api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'http://localhost/private' }) });
  assert.equal(response.status, 400); assert.equal(called, false);
});
test('cancelling an active inspection stops work', async t => {
  const server = await startServer({ collect: async (url, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true })) }); t.after(() => server.close());
  const post = path => fetch(`${server.url}api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://github.com/a/b' }) });
  assert.equal((await post('audit')).status, 202);
  assert.equal((await post('audit')).status, 409);
  await post('cancel');
  await new Promise(r => setTimeout(r, 20));
  const state = await (await fetch(`${server.url}api/state`)).json();
  assert.equal(state.phase, 'cancelled');
});
test('canvas uses the host API and closes its server', async () => {
  let config, closed = 0, opened;
  const extension = await registerCanvas({ createCanvas: c => c, joinSession: async c => { config = c; return { sessionId: 'session', rpc: { canvas: { open: async x => { opened = x; } } } }; }, serve: async () => ({ url: 'http://127.0.0.1:1234/token/', close: async () => { closed++; } }) });
  await config.tools[0].handler(); assert.equal(opened.canvasId, 'repo-auditor');
  assert.equal((await config.canvases[0].open({ instanceId: 'test', sessionId: 'session' })).title, 'Repository Auditor');
  await assert.rejects(config.canvases[0].open({ instanceId: 'x', sessionId: 'other' }));
  await extension.dispose(); assert.equal(closed, 1);
});
const sample = () => ({ repository: { fullName: 'a/b', url: 'https://github.com/a/b', sha: 'b'.repeat(40), private: true, branch: 'main' }, authIdentity: { isAuthenticated: true, login: 'owner', host: 'github.com' }, entries: [{ path: 'AGENTS.md', type: 'blob' }], files: [{ path: 'AGENTS.md', content: 'Run npm test.' }], ci: { available: false, runs: [] }, coverage: { treeComplete: true, skipped: [], limit: 40 }, capturedAt: new Date().toISOString() });
const parent = { rpc: { model: { list: async () => ({ list: [{ id: 'test-model', provider: { kind: 'copilot' } }] }) } } };
async function poll(server, predicate) {
  for (let i = 0; i < 100; i++) { const state = await (await fetch(`${server.url}api/state`)).json(); if (predicate(state)) return state; await new Promise(r => setTimeout(r, 10)); }
  throw new Error('Audit state did not settle');
}
async function startAI(server) {
  await fetch(`${server.url}api/models`);
  assert.equal((await fetch(`${server.url}api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://github.com/a/b', ai: true, model: 'test-model' }) })).status, 202);
}
test('complete hybrid audit passes collector identity and keeps static findings', async t => {
  let passedOptions;
  const { prepareReview } = await import('../src/review.mjs');
  const { RISK_RULES } = await import('../src/risks.mjs');
  const sampleScoreIds = prepareReview(sample()).scoreIds;
  const riskChecks = RISK_RULES.map(r => ({id:r.id,status:'unknown',reason:'Insufficient evidence.',scope:'',action:'',attribution:'unclear',attributionReason:'',affectedChecks:[],citations:[],corroboration:[]}));
  const scoreChecks = sampleScoreIds.map(id => ({ id })).map(c => ({ id: c.id, status: 'unknown', reason: 'The instruction excerpt alone cannot establish the project implementation and configuration.', citations: [] }));
  const readinessChecks = READINESS_CHECKLIST.map(c => ({ id: c.id, status: 'unknown', reason: 'The instruction excerpt alone cannot establish the project implementation and configuration.', action: 'Collect the relevant evidence.', citations: [] }));
  const server = await startServer({ parent, collect: async () => sample(), review: async (parent, model, prompt, options) => { passedOptions = options; return JSON.stringify({ summary: 'Useful instructions.', riskChecks, scoreChecks, readinessChecks: [], findings: [{ category: 'instructions', status: 'Ready', title: 'A test command is documented', detail: 'The sampled file supplies a command.', action: 'Verify it against the project.', citations: [{ path: 'AGENTS.md', line: 1 }] }] }); } }); t.after(() => server.close());
  await startAI(server); const state = await poll(server, s => s.phase === 'complete');
  assert.equal(state.report.review.state, 'complete'); assert.equal(state.report.findings.length, 3);
  assert.ok(state.report.findings.every(f => f.status !== 'Unknown'));
  assert.equal(passedOptions.privateRepository, true); assert.equal(passedOptions.sourceIdentity.login, 'owner');
});
test('review failure preserves static report and explains cleanup failure', async t => {
  const server = await startServer({ parent, collect: async () => sample(), review: async () => { throw Object.assign(new Error('Temporary review data may remain.'), { code: 'REVIEW_CLEANUP' }); } }); t.after(() => server.close());
  await startAI(server); const state = await poll(server, s => s.phase === 'complete');
  assert.equal(state.report.review.state, 'failed'); assert.equal(state.report.findings.length, 2);
  assert.match(state.report.review.error, /Temporary/);
});
test('cancelling AI review preserves the completed file report', async t => {
  const server = await startServer({ parent, collect: async () => sample(), review: async (parent, model, prompt, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true })) }); t.after(() => server.close());
  await startAI(server); await poll(server, s => s.phase === 'reviewing');
  await fetch(`${server.url}api/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const state = await poll(server, s => s.phase === 'cancelled');
  assert.equal(state.report.findings.length, 2); assert.equal(state.report.review.state, 'cancelled');
});
test('retired experiment entry points and assets are unavailable', async t => {
  const server = await startServer(); t.after(() => server.close());
  for (const route of ['experiment', 'experiment-demo']) {
    const response = await fetch(`${server.url}api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://github.com/a/b', execute: true }) });
    assert.equal(response.status, 404);
  }
  for (const route of ['api/experiment.json', 'api/experiment.md', 'api/experiment.patch', 'experiment.js', 'experiment.css']) assert.equal((await fetch(`${server.url}${route}`)).status, 404);
  const state = await (await fetch(`${server.url}api/state`)).json();
  assert.equal(state.phase, 'idle'); assert.equal(Object.hasOwn(state, 'experiment'), false);
});

test('server validates JSON objects, enforces 413/415 statuses, serves PNG without charset, and closes cleanly on failing writes', async t => {
  const server = await startServer({ historyStore: { list: async () => ({ entries: [], skipped: 0 }), save: async () => { throw new Error('disk full'); }, read: async () => { throw new Error('missing'); }, remove: async () => new Promise((_, reject) => setTimeout(() => reject(new Error('remove failed')), 10)) } });
  t.after(() => server.close());
  assert.equal((await fetch(`${server.url}api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json-evil' }, body: '{}' })).status, 415);
  assert.equal((await fetch(`${server.url}api/audit`, { method: 'POST', headers: { 'Content-Type': 'Application/JSON; charset=utf-8' }, body: 'null' })).status, 400);
  assert.equal((await fetch(`${server.url}api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '[]' })).status, 400);
  assert.equal((await fetch(`${server.url}api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pad: 'a'.repeat(5000) }) })).status, 413);
  const png = await fetch(`${server.url}repo-auditor.png`);
  assert.equal(png.headers.get('content-type'), 'image/png');
  const pendingRemove = fetch(`${server.url}api/history/remove`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '00000000-0000-4000-8000-000000000000' }) }).catch(() => {});
  await server.close();
  await pendingRemove;
});

test('api/state supports reportRevision to omit unchanged reports while polling', async t => {
  const server = await startServer({ demo: true }); t.after(() => server.close());
  const first = await (await fetch(`${server.url}api/state`)).json();
  assert.equal(Number.isInteger(first.reportRevision), true);
  assert.equal(first.reportUnchanged, false);
  assert.ok(first.report);
  const unchanged = await (await fetch(`${server.url}api/state?reportRevision=${first.reportRevision}`)).json();
  assert.equal(unchanged.reportUnchanged, true);
  assert.equal(unchanged.report, undefined);
  assert.equal(unchanged.reportRevision, first.reportRevision);
});

test('server exports SARIF 2.1.0 and uses descriptive sanitized export filenames', async t => {
  const server = await startServer({ demo: true }); t.after(() => server.close());
  const sarifRes = await fetch(`${server.url}api/export.sarif`);
  assert.equal(sarifRes.status, 200);
  assert.match(sarifRes.headers.get('content-type'), /^application\/sarif\+json/);
  assert.match(sarifRes.headers.get('content-disposition'), /filename="repo-audit-example-fieldnotes-[a-f0-9]{7}\.sarif"/);
  const sarif = await sarifRes.json();
  assert.equal(sarif.version, '2.1.0');
  assert.ok(sarif.runs[0].results.length > 0);
  const mdRes = await fetch(`${server.url}api/export.md`);
  assert.match(mdRes.headers.get('content-disposition'), /filename="repo-audit-example-fieldnotes-[a-f0-9]{7}\.md"/);
});

test('Copilot chat tools support validated prefill, bounded get_audit_report, and remediation prompts', async () => {
  const { copilotFindingPrompt, copilotTopFixesPrompt } = await import('../src/report-view.mjs');
  const { demoReport } = await import('../src/demo.mjs');
  const report = demoReport();
  const finding = report.findings.find(f => f.status === 'Needs attention' || f.status === 'Blocked');
  const singlePrompt = copilotFindingPrompt(report, finding);
  assert.match(singlePrompt, /example\/fieldnotes/);
  assert.ok(singlePrompt.includes(finding.title));
  assert.ok(singlePrompt.includes(finding.action));
  const topPrompt = copilotTopFixesPrompt(report, 3);
  assert.match(topPrompt, /85\/100/);
  assert.match(topPrompt, /1\. /);

  let config, prefilled = null;
  const extension = await registerCanvas({
    createCanvas: c => c,
    joinSession: async c => { config = c; return { sessionId: 'session', rpc: { canvas: { open: async () => {} } } }; },
    serve: async () => ({
      url: 'http://127.0.0.1:1234/token/',
      prefill: p => { prefilled = p; },
      getReportSummary: async () => ({ score: 85, band: 'Strong', topFindings: [{ id: finding.id, title: finding.title }] }),
      close: async () => {},
    }),
  });
  const openTool = config.tools.find(t => t.name === 'open_repo_auditor');
  const reportTool = config.tools.find(t => t.name === 'get_audit_report');
  assert.ok(openTool && reportTool);
  const msg = await openTool.handler({ url: 'owner/repo', depth: 'deep', includeCopilot: false });
  assert.match(msg, /owner\/repo/);
  await config.canvases[0].open({ instanceId: 'repo-auditor', sessionId: 'session' });
  assert.deepEqual(prefilled, { url: 'owner/repo', depth: 'deep', includeCopilot: false });
  await assert.rejects(() => openTool.handler({ url: 'https://evil.test/a/b' }));
  await assert.rejects(() => openTool.handler({ unknown: 1 }));
  const summary = JSON.parse(await reportTool.handler());
  assert.equal(summary.available, true);
  assert.equal(summary.score, 85);
  await extension.dispose();
});

test('index.html injects saved theme, text size, and reduced-motion attributes to prevent FOUC', async t => {
  const { DEFAULT_PREFERENCES } = await import('../src/preferences.mjs');
  const server = await startServer({ settingsStore: { load: async () => ({ settings: { ...DEFAULT_PREFERENCES, theme: 'dark', textSize: 'large', reduceMotion: true }, warning: '' }) } });
  t.after(() => server.close());
  const html = await (await fetch(server.url)).text();
  assert.match(html, /<html lang="en" data-theme="dark" data-text-size="large" data-reduce-motion="true">/);
});

test('failed new audit preserves previous report instead of wiping it to null', async t => {
  const server = await startServer({ demo: true, collect: async () => { throw new Error('Repo lookup failed'); } });
  t.after(() => server.close());
  const before = await (await fetch(`${server.url}api/state`)).json();
  assert.ok(before.report);
  assert.equal((await fetch(`${server.url}api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://github.com/a/b', ai: false }) })).status, 202);
  const after = await poll(server, s => s.phase === 'error');
  assert.match(after.error, /Repo lookup failed/);
  assert.equal(after.report?.repository?.fullName, before.report.repository.fullName);
});
