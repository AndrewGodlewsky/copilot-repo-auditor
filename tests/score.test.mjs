import test from 'node:test';
import assert from 'node:assert/strict';
import { RISK_RULES } from '../src/risks.mjs';
import { RUBRIC, scoreBand, summarizeScore, scoreSnapshot } from '../src/score.mjs';
const snapshot = (contents = {}, extra = {}) => ({ repository: { url: 'https://github.com/a/b', sha: 'a'.repeat(40) }, entries: Object.keys(contents).map(path => ({ path, type: 'blob' })), files: Object.entries(contents).map(([path, content]) => ({ path, content, truncated: false })), coverage: { treeComplete: true, skipped: [] }, ci: { available: true, runs: [] }, ...extra });
test('rubric totals 100, with fixed weights and unique check IDs', () => {
  assert.equal(RUBRIC.reduce((n, c) => n + c.weight, 0), 100);
  assert.equal(new Set(RUBRIC.map(c => c.id)).size, RUBRIC.length);
  assert.deepEqual(Object.fromEntries(['instructions', 'context', 'setup', 'validation', 'boundaries'].map(id => [id, RUBRIC.filter(c => c.category === id).reduce((n, c) => n + c.weight, 0)])), { instructions: 10, context: 10, setup: 30, validation: 40, boundaries: 10 });
});
test('band boundaries use the requested four disjoint intervals', () => {
  assert.equal(scoreBand(0).id, 'poor'); assert.equal(scoreBand(24).id, 'poor');
  assert.equal(scoreBand(25).id, 'basic'); assert.equal(scoreBand(49).id, 'basic');
  assert.equal(scoreBand(50).id, 'non-production'); assert.equal(scoreBand(74).id, 'non-production');
  assert.equal(scoreBand(75).id, 'strong'); assert.equal(scoreBand(100).id, 'strong');
  assert.deepEqual([0, 25, 50, 75].map(value => scoreBand(value).label), ['Unprepared', 'Limited', 'Reasonable', 'Strong']);
});
test('earned points are deterministic and unknowns cannot inflate the score', () => {
  const checks = RUBRIC.map(c => ({ ...c, status: 'unknown', evidence: [], reason: 'Not assessed' }));
  const unknown = summarizeScore(checks);
  assert.equal(unknown.value, 0); assert.equal(unknown.unknownPoints, 100); assert.equal(unknown.provisional, true);
  const full = summarizeScore(checks.map(c => ({ ...c, status: 'pass' })), RISK_RULES.map(r => ({id:r.id,reviewed:true,status:'not-observed'})));
  assert.equal(full.value, 100); assert.equal(full.provisional, false);
  const partial = summarizeScore(checks.map(c => ({ ...c, status: 'partial' })));
  assert.equal(partial.value, 50);
});
test('adding instruction copies or unrelated files earns no additional points', () => {
  const base = scoreSnapshot(snapshot({ 'AGENTS.md': 'Run npm test.' }));
  const repeated = scoreSnapshot(snapshot({ 'AGENTS.md': 'Run npm test.', 'CLAUDE.md': 'Run npm test.', 'docs/AGENTS.md': 'Run npm test.', 'random.txt': 'hello' }));
  assert.equal(base.value, repeated.value);
});
test('partial discovery and unreadable content remain unknown, not confirmed failures', () => {
  const partial = scoreSnapshot(snapshot({}, { coverage: { treeComplete: false, skipped: [] } }));
  assert.equal(partial.checks.find(c => c.id === 'instruction-entry').status, 'unknown');
  const unreadable = snapshot({ 'package.json': '' }); unreadable.files = [];
  assert.equal(scoreSnapshot(unreadable).checks.find(c => c.id === 'test-command').status, 'unknown');
});
test('placeholder scripts and vendored artifacts do not earn readiness points', () => {
  const result = scoreSnapshot(snapshot({ 'vendor/tool/AGENTS.md': 'rules', 'node_modules/x/tests/a.test.js': 'test()', 'package.json': '{"scripts":{"test":"echo \\"Error: no test specified\\" && exit 1","lint":"echo ok"}}' }));
  assert.equal(result.checks.find(c => c.id === 'instruction-entry').status, 'fail');
  assert.notEqual(result.checks.find(c => c.id === 'test-command').status, 'pass');
  assert.notEqual(result.checks.find(c => c.id === 'static-checks').status, 'pass');
});
test('cosmetic scaffolding does not establish tests, lint, or relevant CI', () => {
  const result = scoreSnapshot(snapshot({ 'README.md': '# App\nInstall with npm ci.', 'AGENTS.md': 'Run npm test.', 'package.json': '{"engines":{"node":">=24"},"scripts":{"test":"node --test","lint":"eslint ."}}', 'package-lock.json': '{}', 'tests/app.test.js': 'test()', '.github/workflows/test.yml': 'jobs: {}', 'CONTRIBUTING.md': 'Open a pull request.' }, { ci: { available: true, runs: [{ status: 'completed', conclusion: 'success', url: 'https://github.com/a/b/actions/runs/1' }] } }));
  for (const id of ['test-files','static-checks','ci-workflow','ci-health']) assert.notEqual(result.checks.find(c => c.id === id).status, 'pass', id);
  assert.ok(result.value < 45); assert.ok(result.provisional);
});
test('an unrelated failing workflow cannot establish validation health', () => {
  const result = scoreSnapshot(snapshot({}, { ci: { available: true, runs: [{ status: 'completed', conclusion: 'failure', url: 'https://github.com/a/b/actions/runs/1' }] } }));
  assert.equal(result.checks.find(c => c.id === 'ci-health').status, 'unknown');
  assert.equal(result.hasFailingCI, false);
  assert.equal(result.ceiling, 100);
});
test('a documented npm command cannot override a known placeholder script', () => {
  const result = scoreSnapshot(snapshot({ 'README.md': 'Run npm test and npm run lint.', 'package.json': JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1', lint: 'echo ok' } }) }));
  assert.equal(result.checks.find(c => c.id === 'test-command').status, 'fail');
  assert.equal(result.checks.find(c => c.id === 'static-checks').status, 'fail');
});
test('inline Rust unit tests provide test evidence', () => {
  const result = scoreSnapshot(snapshot({ 'Cargo.toml': '[package]\nname="app"', 'src/lib.rs': '#[cfg(test)] mod tests { #[test] fn works() { assert_eq!(2, 2); } }' }));
  const check = result.checks.find(c => c.id === 'test-files');
  assert.equal(check.status, 'pass'); assert.equal(check.evidence[0].path, 'src/lib.rs');
});

test('evidence sampling includes lockfiles, alternate CI, and runtime declarations', async () => {
  const { chooseFiles } = await import('../src/github.mjs');
  const paths = ['package-lock.json','.gitlab-ci.yml','.circleci/config.yml','.tool-versions','mise.toml'];
  const selected = chooseFiles(paths.map(path=>({path,type:'blob',size:30})));
  assert.deepEqual(selected.map(f=>f.path).sort(),paths.sort());
});
