import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectReadiness, READINESS_CHECKLIST } from '../src/readiness.mjs';
import { textMetrics } from '../src/file-metrics.mjs';
import { prepareReview, applyReview } from '../src/review.mjs';
import { auditSnapshot } from '../src/audit.mjs';
import { markdownReport } from '../src/export.mjs';

function snapshot(contents = {}, { complete = true, unread = [], truncated = [] } = {}) {
  return { repository: { fullName: 'a/b', url: 'https://github.com/a/b', sha: 'a'.repeat(40) }, capturedAt: '2026-12-05', entries: [...Object.entries(contents).map(([path, content]) => ({ path, type: 'blob', size: Buffer.byteLength(content) })), ...unread.map(path => ({ path, type: 'blob', size: 90000 }))], files: Object.entries(contents).map(([path, content]) => ({ path, content, truncated: truncated.includes(path) })), coverage: { treeComplete: complete, skipped: [] }, ci: { available: false, runs: [] } };
}
const observation = (report, id) => report.checks.find(c => c.id === id).observation;
test('catalog has 62 distinct evidence items, each with two quality objectives', () => {
  assert.equal(READINESS_CHECKLIST.length, 62); assert.equal(new Set(READINESS_CHECKLIST.map(c => c.id)).size, 62);
  assert.ok(READINESS_CHECKLIST.every(c => c.objectives.length === 2 && c.objectives.every(o => o.length > 20)));
});
test('whole-file metrics distinguish bytes, characters, and logical lines without treating excerpts as full files', () => {
  assert.deepEqual(textMetrics('é\r\n\rA\n'), { bytes: 7, characters: 6, lines: 3, nonBlankLines: 2 });
  assert.deepEqual(textMetrics('🙂'), { bytes: 4, characters: 1, lines: 1, nonBlankLines: 1 });
  assert.equal(textMetrics('').lines, 0); assert.equal(textMetrics('\n').lines, 1);
  const s = snapshot({ 'AGENTS.md': 'Short excerpt' }, { truncated: ['AGENTS.md'], unread: ['src/AGENTS.md'] });
  let report = inspectReadiness(s); assert.equal(report.instructions[0].lines, null); assert.equal(report.instructions[1].bytes, 90000);
  s.files[0].metrics = { bytes: 10000, characters: 10000, lines: 300, nonBlankLines: 250 }; s.entries[0].size = 10000;
  report = inspectReadiness(s); assert.equal(report.instructions[0].lines, 300); assert.equal(report.instructions[0].inspection, 'excerpt');
  assert.equal(observation(report, 'instruction-budget').status, 'unknown');
  assert.ok(report.checks.every(c => c.assessment.status === 'unknown'));
});
test('partial trees and unread or truncated content never prove signal absence', () => {
  const partial = inspectReadiness(snapshot({}, { complete: false }));
  assert.equal(observation(partial, 'instruction-entry-points').status, 'unknown');
  const complete = inspectReadiness(snapshot({ 'AGENTS.md': 'Hello' }, { unread: ['src/AGENTS.md'] }));
  assert.equal(observation(complete, 'instruction-commands').status, 'unknown');
  assert.equal(observation(complete, 'lint-configuration').status, 'not-observed');
  const truncated = inspectReadiness(snapshot({ 'AGENTS.md': 'Hello' }, { truncated: ['AGENTS.md'] }));
  assert.equal(observation(truncated, 'instruction-commands').status, 'unknown');
});
test('test inventory excludes data/docs/vendor paths and never converts lexical markers or duplicates into executions or bloat', () => {
  const content = "test('one', () => assert.equal(actual(), 1));";
  const r = inspectReadiness(snapshot({ 'tests/a.test.js': content, 'tests/b.test.js': content, 'tests/c.test.js': content, 'tests/README.md': "test('fake')", 'tests/data.json': '{}', 'node_modules/x/tests/test.js': content }, { truncated: ['tests/c.test.js'] }));
  assert.equal(r.tests.filesObserved, 3); assert.equal(r.tests.declarationMarkers, 3);
  assert.deepEqual(r.tests.duplicateGroups, [['tests/a.test.js', 'tests/b.test.js']]);
  assert.equal(r.tests.executed, null); assert.equal(r.tests.runnerCollected, null);
  assert.equal(r.checks.find(c => c.id === 'test-duplicates').assessment.status, 'unknown');
});
test('default review omits hidden 62-item checklist while opt-in extended review includes the 59 assessable items without changing score arithmetic', () => {
  const s = snapshot({ 'AGENTS.md': 'Run npm test.' }), initial = auditSnapshot(s);
  const fast = prepareReview(s);
  assert.deepEqual(fast.checklistIds, []);
  const prepared = prepareReview(s, { includeChecklist: true });
  assert.equal(prepared.checklistIds.length, 59);
  for (const c of READINESS_CHECKLIST.filter(item => item.requiresExternalEvidence)) assert.equal(prepared.checklistIds.includes(c.id), false);
  for (const c of READINESS_CHECKLIST.filter(item => !item.requiresExternalEvidence)) assert.ok(prepared.prompt.includes(c.id));
  assert.ok(fast.prompt.length < prepared.prompt.length - 15000);
  assert.match(prepared.prompt, /4,000-character cap in June 2026/);
  const response = { summary: 'Review summary', findings: [], readinessChecks: [{ id: 'instruction-commands', status: 'needs-attention', reason: 'A command is given but the manifest was not supplied to verify it.', action: 'Verify the command in the package manifest.', citations: [{ path: 'AGENTS.md', line: 1 }] }] };
  const result = applyReview(initial, prepared, JSON.stringify(response), 'test-model');
  assert.equal(result.readiness.checks.find(c => c.id === 'instruction-commands').assessment.status, 'needs-attention');
  assert.equal(result.readiness.checks.find(c => c.id === 'test-assertions').assessment.status, 'unknown');
  assert.equal(result.score.value, initial.score.value); assert.equal(result.review.checklistReturned, 1);
  const exported = markdownReport(result); assert.doesNotMatch(exported, /Detailed readiness checklist|Quality questions:/); assert.match(exported, /Audit coverage/); assert.equal(result.readiness.checks.length, 62);
});
test('SDK rejects invented/duplicate checklist IDs, false execution claims, and citations outside supplied evidence', () => {
  const s = snapshot({ 'AGENTS.md': 'Run npm test.' }), prepared = prepareReview(s, { checklistIds: READINESS_CHECKLIST.map(c => c.id) }), report = auditSnapshot(s);
  const item = { id: 'instruction-size', status: 'strong', reason: 'Useful guidance.', action: '', citations: [{ path: 'AGENTS.md', line: 1 }] };
  for (const readinessChecks of [[{ ...item, id: 'fake' }], [item, item], [{ ...item, id: 'executed-test-count' }], [{ ...item, citations: [] }], [{ ...item, citations: [{ path: 'AGENTS.md', line: 999 }] }], [{ ...item, citations: [{ runId: 1 }] }]]) {
    const result = applyReview(report, prepared, JSON.stringify({ summary: 'Review', findings: [], readinessChecks }), 'model');
    assert.equal(result.review.checklistReturned, 0); assert.equal(result.review.rejectedItems.length, readinessChecks.length);
    assert.ok(result.readiness.checks.every(c => c.assessment.status === 'unknown' && !c.assessment.reviewed));
  }
});
test('CI citations must address a supplied run, job, and step, not omitted metadata', () => {
  const s = snapshot({ '.github/workflows/check.yml': 'run: npm test' });
  s.ci = { available: true, runs: [{ id: 7, name: 'Checks', status: 'completed', conclusion: 'success', url: 'https://github.com/a/b/actions/runs/7', jobs: [{ name: 'test', url: 'https://github.com/a/b/actions/runs/7/job/9', steps: [{ name: 'npm test', status: 'completed', conclusion: 'success', durationSeconds: 10 }] }] }] };
  const report = auditSnapshot(s), prepared = prepareReview(s, { includeChecklist: true });
  const response = citation => JSON.stringify({ summary: 'Review', findings: [], readinessChecks: [{ id: 'ci-step-evidence', status: 'strong', reason: 'The supplied named step completed successfully; this does not count executed tests.', action: '', citations: [citation] }] });
  const result = applyReview(report, prepared, response({ runId: 7, jobIndex: 0, stepIndex: 0 }), 'model');
  assert.match(result.readiness.checks.find(c => c.id === 'ci-step-evidence').assessment.evidence[0].url, /job\/9$/);
  for (const citation of [{ runId: 8 }, { runId: 7, jobIndex: -1 }, { runId: 7, jobIndex: 0, stepIndex: 99 }, { runId: 7, stepIndex: 0 }, null]) {
    const rejected = applyReview(report, prepared, response(citation), 'model');
    assert.equal(rejected.review.checklistReturned, 0); assert.equal(rejected.review.rejectedItems.length, 1);
  }
});
test('large quoted evidence stays within the SDK budget and marks shortened content', () => {
  const s = snapshot(Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`src/${i}.test.js`, ('"\\\n').repeat(2600)])));
  const prepared = prepareReview(s);
  assert.ok(prepared.prompt.length <= 98000); assert.ok(prepared.files.every(f => f.truncated));
  assert.ok(prepared.files.every(f => f.content.length > 0));
});

test('SDK CI subsets disclose omitted runs, jobs, and steps', () => {
  const s = snapshot();
  const job = { name: 'Job', stepsPartial: false, steps: Array.from({ length: 9 }, (_, i) => ({ name: `Step ${i}` })) };
  s.ci = { available: true, partial: false, runs: Array.from({ length: 7 }, (_, i) => ({ id: i + 1, name: 'CI', jobsPartial: false, jobs: Array.from({ length: 5 }, () => job) })) };
  const { ci } = prepareReview(s);
  assert.equal(ci.partial, true); assert.equal(ci.runs.length, 6); assert.equal(ci.runsCollected, 7);
  assert.equal(ci.runs[0].jobsPartial, true); assert.equal(ci.runs[0].jobs.length, 4); assert.equal(ci.runs[0].jobsCollected, 5);
  assert.equal(ci.runs[0].jobs[0].stepsPartial, true); assert.equal(ci.runs[0].jobs[0].steps.length, 8); assert.equal(ci.runs[0].jobs[0].stepsCollected, 9);
});
