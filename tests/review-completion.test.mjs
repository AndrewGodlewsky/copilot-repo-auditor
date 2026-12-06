import test from 'node:test';
import assert from 'node:assert/strict';
import { auditSnapshot } from '../src/audit.mjs';
import { prepareReview, applyReview } from '../src/review.mjs';
import { RUBRIC } from '../src/score.mjs';
import { READINESS_CHECKLIST } from '../src/readiness.mjs';
import { startServer } from '../src/server.mjs';
import { markdownReport } from '../src/export.mjs';
const snapshot = { repository: { fullName: 'a/b', url: 'https://github.com/a/b', sha: 'a'.repeat(40) }, entries: [{ path: 'AGENTS.md', type: 'blob' }], files: [{ path: 'AGENTS.md', content: 'Run npm test.', truncated: false }], coverage: { treeComplete: true, skipped: [] }, ci: { available: false, runs: [] } };
const response = { summary: 'Review of the supplied instructions.', findings: [] };
const scoreAnswer = { id: 'instruction-quality', status: 'partial', reason: 'A command is supplied but its manifest is not included.', citations: [{ path: 'AGENTS.md', line: 1 }] };
const unknownScores = RUBRIC.filter(c => c.review).map(c => ({ id: c.id, status: 'unknown', reason: 'The single instruction excerpt does not include the source or configuration needed for this criterion.', citations: [] }));
const unknownChecklist = READINESS_CHECKLIST.map(c => ({ id: c.id, status: 'unknown', reason: 'The required source, configuration, or execution evidence is not in the supplied excerpt.', action: 'Collect the relevant evidence before deciding.', citations: [] }));

test('an omitted scoring array cannot produce a completed AI review', () => {
  const report = applyReview(auditSnapshot(snapshot), prepareReview(snapshot), JSON.stringify(response), 'fixture');
  assert.equal(report.review.state, 'incomplete');
  assert.equal(report.review.scoreReturned, 0); assert.equal(report.review.scoreTotal, 6);
  assert.equal(report.review.missingScoreChecks.length, 6); assert.equal(report.review.missingChecklistChecks.length, 62);
  assert.equal(report.score.checks.find(c => c.id === 'instruction-quality').reviewed, false);
  assert.match(report.score.checks.find(c => c.id === 'instruction-quality').reason, /did not return/);
  const exported = markdownReport(report); assert.match(exported, /State: incomplete/); assert.match(exported, /Assessment missing/); assert.match(exported, /Responses: 0\/6 scoring checks; 0\/62 checklist items/);
});

test('explicit insufficient evidence counts as an answer without awarding points', () => {
  const report = applyReview(auditSnapshot(snapshot), prepareReview(snapshot), JSON.stringify({ ...response, scoreChecks: unknownScores, readinessChecks: unknownChecklist }), 'fixture');
  assert.equal(report.review.state, 'complete'); assert.equal(report.review.scoreReturned, 6); assert.equal(report.review.checklistReturned, 62);
  assert.equal(report.score.provisional, true); assert.equal(report.score.checks.find(c => c.id === 'instruction-quality').reviewed, true);
  assert.equal(report.score.checks.find(c => c.id === 'instruction-quality').earned, 0);
  assert.match(markdownReport(report), /Insufficient evidence/);
});

test('follow-up requests only missing IDs and preserves validated findings and assessments', () => {
  const initial = applyReview(auditSnapshot(snapshot), prepareReview(snapshot), JSON.stringify({ ...response, scoreChecks: [scoreAnswer], readinessChecks: [unknownChecklist[0]] }), 'fixture');
  const prepared = prepareReview(snapshot, { scoreIds: initial.review.missingScoreChecks, checklistIds: initial.review.missingChecklistChecks, followup: true });
  assert.equal(prepared.scoreIds.includes(scoreAnswer.id), false); assert.equal(prepared.checklistIds.includes(unknownChecklist[0].id), false);
  const final = applyReview(initial, prepared, JSON.stringify({ ...response, scoreChecks: unknownScores.filter(c => c.id !== scoreAnswer.id), readinessChecks: unknownChecklist.slice(1) }), 'fixture');
  assert.equal(final.review.state, 'complete'); assert.deepEqual(final.findings, initial.findings);
  assert.deepEqual(final.score.checks.find(c => c.id === scoreAnswer.id), initial.score.checks.find(c => c.id === scoreAnswer.id));
  assert.equal(final.review.summary, initial.review.summary);
  assert.throws(() => applyReview(initial, prepared, JSON.stringify({ ...response, scoreChecks: [scoreAnswer] }), 'fixture'));
  assert.throws(() => applyReview(initial, prepared, JSON.stringify({ ...response, readinessChecks: [unknownChecklist[0]] }), 'fixture'));
});

const parent = { rpc: { model: { list: async () => ({ list: [{ id: 'fixture', provider: { kind: 'copilot' } }] }) } } };
async function run(server) {
  await fetch(`${server.url}api/models`);
  assert.equal((await fetch(`${server.url}api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://github.com/a/b', ai: true, model: 'fixture' }) })).status, 202);
}
async function poll(server, predicate) {
  for (let i = 0; i < 200; i++) { const state = await (await fetch(`${server.url}api/state`)).json(); if (predicate(state)) return state; await new Promise(r => setTimeout(r, 10)); }
  throw new Error('Audit did not settle');
}
test('server repairs missing assessments once with the same identity and preserves earlier answers', async t => {
  let calls = 0;
  const server = await startServer({ parent, collect: async () => ({ ...snapshot, authIdentity: { login: 'owner' } }), review: async (host, model, prompt, options) => {
    calls++; assert.equal(model, 'fixture'); assert.equal(options.sourceIdentity.login, 'owner');
    if (calls === 1) return JSON.stringify({ ...response, scoreChecks: [scoreAnswer], readinessChecks: unknownChecklist });
    assert.match(prompt, /targeted follow-up/); assert.ok(!prompt.includes('"id":"instruction-quality"'));
    return JSON.stringify({ scoreChecks: unknownScores.filter(c => c.id !== scoreAnswer.id) });
  } }); t.after(() => server.close());
  await run(server); const state = await poll(server, s => s.phase === 'complete');
  assert.equal(calls, 2); assert.equal(state.report.review.state, 'complete'); assert.equal(state.report.review.attempts, 2);
  assert.equal(state.report.review.scoreReturned, 6); assert.equal(state.report.review.checklistReturned, 62);
  assert.equal(state.report.score.checks.find(c => c.id === scoreAnswer.id).earned, 7.5);
  const logs = await (await fetch(`${server.url}api/logs`)).json(); assert.ok(logs.entries.some(e => e.event === 'review.followup'));
});
test('persistent omissions stop after two attempts and never report a complete review', async t => {
  let calls = 0;
  const server = await startServer({ parent, collect: async () => snapshot, review: async () => { calls++; return JSON.stringify(response); } }); t.after(() => server.close());
  await run(server); const state = await poll(server, s => s.phase === 'complete');
  assert.equal(calls, 2); assert.equal(state.report.review.state, 'incomplete'); assert.equal(state.report.review.scoreReturned, 0);
  assert.match(state.message, /missing AI assessments/);
  const logs = await (await fetch(`${server.url}api/logs`)).json(); assert.ok(logs.entries.some(e => e.event === 'review.incomplete'));
});
for (const stop of ['failure', 'cancel']) test(`follow-up ${stop} preserves validated first-pass assessments`, async t => {
  let calls = 0, followupStarted;
  const started = new Promise(resolve => { followupStarted = resolve; });
  const server = await startServer({ parent, collect: async () => snapshot, review: async (host, model, prompt, { signal }) => {
    if (++calls === 1) return JSON.stringify({ ...response, scoreChecks: [scoreAnswer] });
    followupStarted();
    if (stop === 'failure') throw new Error('private model detail');
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true }));
  } }); t.after(() => server.close());
  await run(server); await started;
  if (stop === 'cancel') await fetch(`${server.url}api/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const state = await poll(server, s => ['complete', 'cancelled'].includes(s.phase));
  assert.equal(calls, 2); assert.equal(state.report.review.state, stop === 'failure' ? 'failed' : 'cancelled');
  assert.equal(state.report.score.checks.find(c => c.id === scoreAnswer.id).earned, 7.5);
  assert.equal(state.report.review.scoreReturned, 1); assert.ok(!state.report.review.error.includes('private model detail'));
});
