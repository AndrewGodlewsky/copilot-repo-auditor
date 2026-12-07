import test from 'node:test';
import assert from 'node:assert/strict';
import { auditSnapshot } from '../src/audit.mjs';
import { parseRepository } from '../src/github.mjs';

export const snapshot = (files = {}, extra = {}) => ({
  repository: { fullName: 'example/service', url: 'https://github.com/example/service', private: false, branch: 'main', sha: 'a'.repeat(40) },
  entries: Object.keys(files).map(path => ({ path, type: 'blob', size: files[path].length })),
  files: Object.entries(files).map(([path, content]) => ({ path, content, truncated: false })),
  coverage: { treeComplete: true, skipped: [], limit: 40 },
  ci: { available: true, runs: [] }, capturedAt: '2026-12-05T12:00:00Z', ...extra,
});
test('accepts GitHub root/tree URLs, owner/repo shorthand, and configured GHES hosts while rejecting unsafe URLs', () => {
  assert.deepEqual(parseRepository('https://github.com/owner/repo.git/'), { host: 'github.com', owner: 'owner', repo: 'repo', branch: null, subpath: '', treePath: '' });
  assert.deepEqual(parseRepository('owner/repo'), { host: 'github.com', owner: 'owner', repo: 'repo', branch: null, subpath: '', treePath: '' });
  assert.deepEqual(parseRepository('github.com/owner/repo/tree/feature/packages/web'), { host: 'github.com', owner: 'owner', repo: 'repo', branch: 'feature', subpath: 'packages/web', treePath: 'feature/packages/web' });
  assert.deepEqual(parseRepository('https://github.corp.example.com/org/app', { allowedHosts: ['github.corp.example.com'] }), { host: 'github.corp.example.com', owner: 'org', repo: 'app', branch: null, subpath: '', treePath: '' });
  for (const url of ['https://evil.test/a/b', 'https://github.com/a/b/blob/main/README.md', 'https://github.com/a/b/tree/main/../etc', 'https://user:pass@github.com/a/b', 'file:///a/b', 'https://github.com/a/b?q=x', 'https://github.com/a/..', 'https://github.com/a/b#x']) assert.throws(() => parseRepository(url), url);
});
test('empty complete repo needs instructions but does not invent test failures', () => {
  const report = auditSnapshot(snapshot());
  assert.equal(report.categories.find(c => c.id === 'instructions').status, 'Needs attention');
  assert.equal(report.categories.find(c => c.id === 'validation').status, 'Unknown');
  assert.equal(report.review.state, 'not-run');
});
test('partial tree means missing instructions are unknown', () => {
  const report = auditSnapshot(snapshot({}, { coverage: { treeComplete: false, skipped: [], limit: 40 } }));
  assert.equal(report.categories.find(c => c.id === 'instructions').status, 'Unknown');
});
test('instruction existence alone never establishes instruction quality', () => {
  const report = auditSnapshot(snapshot({ 'AGENTS.md': 'Be helpful.' }));
  assert.notEqual(report.categories.find(c => c.id === 'instructions').status, 'Ready');
  assert.equal(report.score.checks.find(c => c.id === 'instruction-quality').status, 'unknown');
  assert.equal(report.findings.some(f => f.status === 'Unknown'), false, 'Generic file-inspection prompts are not findings');
});
test('failed CI is attached to validation with a linked finding', () => {
  const report = auditSnapshot(snapshot({ 'package.json': '{"scripts":{"test":"node --test"}}', 'tests/app.test.js': 'test("works", () => {})' }, { ci: { available: true, runs: [{ name: 'Tests', status: 'completed', conclusion: 'failure', url: 'https://github.com/example/service/actions/runs/1' }] } }));
  assert.equal(report.categories.find(c => c.id === 'validation').status, 'Blocked');
  assert.ok(report.findings.some(f => f.evidence.some(e => e.url.includes('/actions/runs/'))));
});
test('unreadable package manifest remains unknown, not missing test command', () => {
  const s = snapshot({ 'package.json': '{}' }); s.files = []; s.coverage.skipped = [{ path: 'package.json', reason: 'unavailable' }];
  const report = auditSnapshot(s);
  assert.equal(report.categories.find(c => c.id === 'validation').status, 'Unknown');
});
test('vendored instructions and tests cannot establish project readiness', () => {
  const report = auditSnapshot(snapshot({ 'vendor/lib/AGENTS.md': 'rules', 'node_modules/lib/tests/a.test.js': 'test()' }));
  assert.equal(report.categories.find(c => c.id === 'instructions').status, 'Needs attention');
  assert.match(report.categories.find(c => c.id === 'validation').summary, /^0 test-like/);
});
test('unrelated successful CI does not prove tests ran', () => {
  const report = auditSnapshot(snapshot({ 'package.json': '{"scripts":{"lint":"eslint ."}}', 'tests/a.test.js': 'test()' }, { ci: { available: true, runs: [{ name: 'Deploy docs', status: 'completed', conclusion: 'success', url: 'https://github.com/a/b/actions/runs/1' }] } }));
  assert.equal(report.categories.find(c => c.id === 'validation').status, 'Unknown');
});
test('failure evidence includes the failing workflow even after several successes', () => {
  const runs = Array.from({ length: 5 }, (_, i) => ({ name: `workflow-${i}`, status: 'completed', conclusion: i === 4 ? 'failure' : 'success', url: `https://github.com/a/b/actions/runs/${i}` }));
  const report = auditSnapshot(snapshot({}, { ci: { available: true, runs } }));
  assert.ok(report.findings.find(f => f.category === 'validation').evidence.some(e => e.url.endsWith('/4')));
});

test('unrelated deploy workflow failure does not mark validation Blocked when validation CI passes', () => {
  const snap = snapshot({
    'package.json': JSON.stringify({ name: 'app', scripts: { test: 'node --test' } }),
    'tests/a.test.mjs': "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('ok', () => { assert.equal(1, 1); });",
    '.github/workflows/test.yml': 'name: Tests\non: push\njobs:\n  checks:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Run tests\n        run: npm test\n',
  }, {
    ci: {
      available: true,
      runs: [
        { path: '.github/workflows/test.yml', name: 'Tests', status: 'completed', conclusion: 'success', jobsAvailable: true, jobs: [{ name: 'checks', status: 'completed', conclusion: 'success', steps: [{ name: 'Run tests', status: 'completed', conclusion: 'success' }] }] },
        { path: '.github/workflows/deploy.yml', name: 'Deploy', status: 'completed', conclusion: 'failure', url: 'https://github.com/example/service/actions/runs/9' },
      ],
    },
  });
  const report = auditSnapshot(snap);
  assert.equal(report.score.checks.find(c => c.id === 'ci-health').status, 'pass');
  assert.notEqual(report.categories.find(c => c.id === 'validation').status, 'Blocked');
});

test('general AI development readiness does not prefer a provider instruction format or require Copilot files', () => {
  const paths = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.cursor/rules/project.mdc', '.github/copilot-instructions.md'];
  const reports = paths.map(path => auditSnapshot(snapshot({ [path]: 'Run npm test. Keep public interfaces compatible.' })));
  for (const report of reports) {
    assert.equal(report.score.value, reports[0].score.value);
    assert.deepEqual(report.categories.map(c => c.id), ['instructions', 'context', 'setup', 'validation', 'boundaries']);
    assert.equal(report.findings.some(f => f.category === 'copilot' || /Provide instructions Copilot|Use AGENTS\.md or/.test(f.action)), false);
    assert.equal(report.score.checks.find(c => c.id === 'instruction-quality').status, 'unknown');
    assert.equal(report.rubricVersion, report.score.version); assert.equal(report.schemaVersion, 8);
  }
});
