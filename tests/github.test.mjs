import test from 'node:test';
import assert from 'node:assert/strict';
import { collectRepository, chooseFiles, LIMITS } from '../src/github.mjs';

test('snapshot uses immutable commit for tree, files and CI; file failures remain explicit', async () => {
  const calls = [], sha = 'b'.repeat(40);
  const request = async path => {
    calls.push(path);
    if (path === '/repos/a/b') return { full_name: 'a/b', default_branch: 'main', private: true };
    if (path.includes('/commits/')) return { sha };
    if (path.includes('/git/trees/')) return { truncated: false, tree: [{ path: 'README.md', type: 'blob', size: 2 }, { path: 'AGENTS.md', type: 'blob', size: 2 }] };
    if (path.includes('/actions/runs')) return { workflow_runs: [] };
    if (path.includes('AGENTS.md')) throw new Error('unavailable');
    return { encoding: 'base64', content: Buffer.from('Hi').toString('base64') };
  };
  const result = await collectRepository('https://github.com/a/b', { request });
  assert.equal(result.repository.sha, sha);
  assert.equal(result.files.length, 1);
  assert.equal(result.coverage.skipped.length, 1);
  for (const path of calls.filter(p => /contents|trees|actions/.test(p))) assert.ok(path.includes(sha), path);
});
test('sampling excludes secrets, vendor code, symlinks and oversized files', () => {
  const paths = ['README.md', '.env', '.env.example', 'secrets/token.json', 'node_modules/a/AGENTS.md', 'tests/app.test.js', 'AGENTS.md'];
  const entries = paths.map(path => ({ path, type: 'blob', mode: '100644', size: path === 'AGENTS.md' ? 900000 : 20 }));
  entries.push({ path: 'docs/AGENTS.md', type: 'blob', mode: '120000', size: 20 });
  assert.deepEqual(chooseFiles(entries).map(e => e.path).sort(), ['.env.example', 'README.md', 'tests/app.test.js'].sort());
});
test('recognized Python and Rust runtime pins are included in the evidence sample', () => {
  const paths = ['.python-version', 'rust-toolchain', 'rust-toolchain.toml'];
  assert.deepEqual(chooseFiles(paths.map(path => ({ path, type: 'blob', mode: '100644', size: 50 }))).map(e => e.path).sort(), paths.sort());
});

test('selection reserves configuration, test, and source evidence among many documents', () => {
  const names = [...Array.from({ length: 30 }, (_, i) => `docs/${i}.md`), ...Array.from({ length: 20 }, (_, i) => `tests/${i}.test.js`), 'src/main.ts', 'tsconfig.json', 'eslint.config.mjs', 'vitest.config.ts', 'AGENTS.md'];
  const selected = chooseFiles(names.map(path => ({ path, type: 'blob', size: 20 })));
  assert.ok(selected.length <= LIMITS.files);
  for (const path of ['src/main.ts', 'tsconfig.json', 'eslint.config.mjs', 'vitest.config.ts']) assert.ok(selected.some(e => e.path === path));
  assert.equal(selected.filter(e => e.path.startsWith('tests/')).length, 12);
});

test('scoped Claude rules are sampled and test data cannot consume code-test slots', () => {
  const names = ['.claude/rules/checks.md', '.claude/rules/nested/api.md', 'tests/unit/test_checkout.py', ...Array.from({ length: 20 }, (_, i) => `tests/${i}.json`)];
  const selected = chooseFiles(names.map(path => ({ path, type: 'blob', size: 10 })));
  assert.deepEqual(selected.map(f => f.path).sort(), ['.claude/rules/checks.md', '.claude/rules/nested/api.md', 'tests/unit/test_checkout.py']);
});

test('collector measures complete files before excerpting and pins CI jobs to the selected attempt and commit', async () => {
  const sha = 'b'.repeat(40), calls = [], text = 'line\r\n'.repeat(2000);
  const job = { run_id: 3, run_attempt: 2, head_sha: sha, name: 'Tests', started_at: '2026-12-05T10:00:00Z', completed_at: '2026-12-05T10:00:30Z', steps: [{ name: 'npm test', status: 'completed', conclusion: 'success', started_at: '2026-12-05T10:00:05Z', completed_at: '2026-12-05T10:00:25Z' }] };
  const request = async path => {
    calls.push(path);
    if (path === '/repos/a/b') return { full_name: 'a/b', default_branch: 'main' };
    if (path.includes('/commits/')) return { sha };
    if (path.includes('/git/trees/')) return { tree: [{ path: 'AGENTS.md', type: 'blob', size: Buffer.byteLength(text) }] };
    if (path.includes('/contents/')) return { encoding: 'base64', content: Buffer.from(text).toString('base64') };
    if (path.includes('/attempts/2/jobs')) return { total_count: 4, jobs: [job, { ...job, run_attempt: 1 }, { ...job, head_sha: 'x'.repeat(40) }, { ...job, run_id: 999 }] };
    if (path.includes('/actions/runs?')) return { total_count: 1, workflow_runs: [{ id: 3, run_attempt: 2, head_sha: sha, workflow_id: 1, name: 'CI', conclusion: 'success', status: 'completed' }] };
    throw new Error('Unexpected request');
  };
  const result = await collectRepository('https://github.com/a/b', { request });
  assert.equal(result.files[0].metrics.lines, 2000); assert.equal(result.files[0].truncated, true); assert.equal(result.files[0].content.length, 8000);
  assert.equal(result.ci.runs[0].jobs.length, 1); assert.equal(result.ci.runs[0].jobsPartial, true);
  assert.equal(result.ci.runs[0].jobs[0].durationSeconds, 30); assert.equal(result.ci.runs[0].jobs[0].steps[0].durationSeconds, 20);
  assert.ok(calls.some(path => path.endsWith('/actions/runs/3/attempts/2/jobs?per_page=20')));
});
