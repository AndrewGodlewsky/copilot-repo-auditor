import test from 'node:test';
import assert from 'node:assert/strict';
import { collectRepository, chooseFiles } from '../src/github.mjs';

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
