import test from 'node:test';
import assert from 'node:assert/strict';
import { auditSnapshot } from '../src/audit.mjs';
import { applyDeterministicFallback } from '../src/fallback-review.mjs';
import { assessmentLabel, assessmentReason, isReviewUnavailable, scoreUncertainty } from '../src/assessment.mjs';
import { htmlReport } from '../src/html-report.mjs';
import { startServer } from './helpers/server.mjs';

const makeSnapshot = (files, { treeComplete = true, extraEntries = [] } = {}) => ({
  repository: { fullName: 'o/r', branch: 'main', sha: 'a'.repeat(40), url: 'https://github.com/o/r', private: false },
  entries: [...Object.keys(files).map(path => ({ path, type: 'blob' })), ...extraEntries.map(path => ({ path, type: 'blob' }))],
  files: Object.entries(files).map(([path, content]) => ({ path, content, truncated: false })),
  coverage: { treeComplete, skipped: [], limit: 60, selected: Object.keys(files).length, eligibleFiles: Object.keys(files).length, notSelected: 0, oversizedFiles: 0, groups: [], inspectedFiles: [] },
  ci: { available: true, runs: [] },
});

const strongRepo = makeSnapshot({
  'AGENTS.md': [
    '# Agent Instructions',
    '',
    '## Invariants',
    '- Strictly read-only: never modify audited repositories or run repository scripts.',
    '- Keep zero runtime npm dependencies in `src/index.mjs`.',
    '- Every push to main must bump the version.',
    '',
    '## Commands',
    '- Run `npm test` and `npm run check` before pushing.',
    '- See `docs/design.md` for architecture and module boundaries.',
  ].join('\n'),
  'README.md': [
    '# Sample Tool',
    'Sample Tool inspects GitHub repositories in read-only mode to produce structured readiness reports for coding agents across languages and workflows.',
    '',
    '## Architecture',
    'The core analyzer lives in `src/index.mjs` and reads manifests, tests, and CI workflows without executing project code.',
    '',
    '## Setup & Environment',
    'Requires Node.js >= 24. No external database, Redis, or extra services are needed; run `npm install` and `npm test`.',
  ].join('\n'),
  'docs/design.md': [
    '# Architecture & Design',
    '## Overview',
    'The module in `src/index.mjs` parses files and validates boundaries. Security boundaries prevent executing untrusted code.',
    'Follow ES module conventions and strict assertions across `tests/index.test.mjs` and `tests/edge.test.mjs`.',
  ].join('\n'),
  'CONTRIBUTING.md': '# Contributing\nRun `npm test` and `npm run check` before opening a pull request. Follow existing code style conventions.\n',
  'package.json': JSON.stringify({
    name: 'sample-tool',
    engines: { node: '>=24' },
    dependencies: {},
    scripts: { test: 'node --test', check: 'node --check src/index.mjs' },
  }),
  'src/index.mjs': 'export function add(a, b) { if (typeof a !== "number") throw new TypeError("invalid"); return a + b; }\n',
  'tests/index.test.mjs': [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { add } from '../src/index.mjs';",
    "test('adds numbers', () => { assert.equal(add(2, 3), 5); });",
    "test('rejects invalid input', () => { assert.throws(() => add('x', 1), /invalid/); });",
  ].join('\n'),
  'tests/edge.test.mjs': [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { add } from '../src/index.mjs';",
    "test('handles zero boundary', () => { assert.equal(add(0, 0), 0); });",
  ].join('\n'),
}, { extraEntries: ['.editorconfig', 'scripts/check.mjs'] });

test('deterministic fallback scores all 6 qualitative checks on a well-documented repo with citations', () => {
  const base = auditSnapshot(strongRepo);
  const { report, assessedIds } = applyDeterministicFallback(base, strongRepo);
  assert.deepEqual(
    assessedIds.sort(),
    ['change-boundaries', 'context-quality', 'conventions', 'environment-guide', 'instruction-quality', 'test-quality'],
  );
  assert.equal(report.review.fallbackUsed, true);
  assert.ok(report.score.value > base.score.value);
  for (const id of assessedIds) {
    const check = report.score.checks.find(c => c.id === id);
    assert.equal(check.status, 'pass', `${id} should pass`);
    assert.equal(check.source, 'Deterministic fallback');
    assert.equal(check.fallback, true);
    assert.equal(check.reviewed, false);
    assert.ok(check.evidence.length > 0, `${id} should include evidence citations`);
    assert.match(check.reason, /^Deterministic fallback scan/);
  }
});

test('deterministic fallback detects broken npm script references and partial evidence', () => {
  const partialRepo = makeSnapshot({
    'AGENTS.md': '# Guide\nRun `npm run nonexistent` to verify changes. Must follow project constraints in `src/app.mjs`.\n',
    'README.md': '# Mini App\nA small utility that converts CSV rows into JSON objects for local workflows and reports with minimal setup.\n',
    'package.json': JSON.stringify({ name: 'mini', scripts: { test: 'node --test' } }),
    'src/app.mjs': 'export const ok = () => true;\n',
    'tests/app.test.mjs': "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('basic', () => { assert.equal(1, 1); });\n",
  });
  const base = auditSnapshot(partialRepo);
  const { report } = applyDeterministicFallback(base, partialRepo);
  const instr = report.score.checks.find(c => c.id === 'instruction-quality');
  assert.equal(instr.status, 'partial');
  assert.match(instr.reason, /nonexistent/);
  const testQuality = report.score.checks.find(c => c.id === 'test-quality');
  assert.equal(testQuality.status, 'partial');
});

test('deterministic fallback leaves partial-tree unknowns unreviewed and preserves validated AI answers', () => {
  const incompleteRepo = makeSnapshot({}, { treeComplete: false });
  const base = auditSnapshot(incompleteRepo);
  const { report, assessedIds } = applyDeterministicFallback(base, incompleteRepo);
  assert.deepEqual(assessedIds, []);
  assert.equal(report.review.fallbackUsed, undefined);

  const partialAI = auditSnapshot(strongRepo);
  partialAI.score.checks = partialAI.score.checks.map(c =>
    c.id === 'instruction-quality'
      ? { ...c, status: 'partial', earned: 4, reviewed: true, source: 'Copilot assessment', reason: 'AI judged partial.' }
      : c,
  );
  const { report: merged, assessedIds: mergedIds } = applyDeterministicFallback(partialAI, strongRepo);
  assert.equal(mergedIds.includes('instruction-quality'), false);
  const preserved = merged.score.checks.find(c => c.id === 'instruction-quality');
  assert.equal(preserved.status, 'partial');
  assert.equal(preserved.source, 'Copilot assessment');
  assert.equal(preserved.reviewed, true);
});

test('unreviewed checks after failed AI show non-misleading copy and red review-failed styling', () => {
  const report = auditSnapshot(makeSnapshot({}, { treeComplete: false }));
  report.review = { ...report.review, state: 'failed', error: 'AI timed out.' };
  const check = report.score.checks.find(c => c.id === 'instruction-quality');
  assert.equal(isReviewUnavailable(report.review, check), true);
  assert.equal(assessmentLabel(report.review, check), 'Not reviewed — AI did not complete');
  assert.match(assessmentReason(report.review, check), /not a confirmed repository failure/i);
  assert.match(scoreUncertainty(report), /not reviewed because AI review did not complete/i);

  const html = htmlReport(report);
  assert.ok(html.includes('status review-failed'));
  assert.ok(html.includes('Not reviewed — AI did not complete'));
  assert.ok(html.includes('.status.review-failed{color:#ad343f'));
});

test('server automatically applies deterministic fallback on AI failure, but not on file-only or cancelled runs', async t => {
  const parent = { rpc: { model: { list: async () => ({ list: [{ id: 'fixture', name: 'Fixture', provider: { kind: 'copilot' } }] }) } } };
  const server = await startServer({
    parent,
    collect: async () => strongRepo,
    review: async () => { throw new Error('Simulated provider outage'); },
  });
  t.after(() => server.close());

  const origin = new URL(server.url).origin;
  const post = async (path, body) => {
    const res = await fetch(`${server.url}api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(body),
    });
    assert.equal(res.ok, true, `POST api/${path} failed with ${res.status}`);
    return res;
  };
  const poll = async afterRunStartedAt => {
    for (let i = 0; i < 80; i++) {
      const state = await (await fetch(`${server.url}api/state`)).json();
      if ((afterRunStartedAt === undefined || state.runStartedAt !== afterRunStartedAt) && ['complete', 'cancelled', 'error'].includes(state.phase)) return state;
      await new Promise(r => setTimeout(r, 15));
    }
    throw new Error('Timed out waiting for audit');
  };

  // 1) File inspection only (ai: false) must NOT trigger fallback
  await post('audit', { url: 'https://github.com/o/r', ai: false });
  const staticState = await poll();
  assert.equal(staticState.report.review.state, 'not-run');
  assert.equal(staticState.report.review.fallbackUsed, undefined);
  assert.equal(staticState.report.score.checks.find(c => c.id === 'instruction-quality').status, 'unknown');

  // 2) AI enabled (ai: true) and failing MUST trigger deterministic fallback
  await fetch(`${server.url}api/models`);
  await post('audit', { url: 'https://github.com/o/r', ai: true, model: 'fixture' });
  const fallbackState = await poll(staticState.runStartedAt);
  assert.equal(fallbackState.report.review.state, 'failed');
  assert.equal(fallbackState.report.review.fallbackUsed, true);
  assert.ok(fallbackState.report.review.fallbackChecks.includes('instruction-quality'));
  assert.ok(fallbackState.report.score.value > staticState.report.score.value);
  const logs = await (await fetch(`${server.url}api/logs`)).json();
  assert.ok(logs.entries.some(e => e.event === 'review.fallback' && e.fallbackAssessed >= 5));
});
