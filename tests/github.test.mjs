import test from 'node:test';
import assert from 'node:assert/strict';
import { collectRepository, chooseFiles, LIMITS } from '../src/github.mjs';
import { prepareReview } from '../src/review.mjs';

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
  const paths = ['README.md', '.env', '.env.example', '.npmrc', '.pypirc', '.netrc', '.envrc', 'id_rsa', 'id_ed25519', 'certs/app.jks', 'certs/key.p8', 'infra/prod.tfvars', 'secrets/token.json', 'node_modules/a/AGENTS.md', 'tests/app.test.js', 'AGENTS.md'];
  const entries = paths.map(path => ({ path, type: 'blob', mode: '100644', size: path === 'AGENTS.md' ? 900000 : 20 }));
  entries.push({ path: 'docs/AGENTS.md', type: 'blob', mode: '120000', size: 20 });
  assert.deepEqual(chooseFiles(entries).map(e => e.path).sort(), ['.env.example', 'README.md', 'tests/app.test.js'].sort());
});
test('recognized Python and Rust runtime pins are included in the evidence sample', () => {
  const paths = ['.python-version', 'rust-toolchain', 'rust-toolchain.toml'];
  assert.deepEqual(chooseFiles(paths.map(path => ({ path, type: 'blob', mode: '100644', size: 50 }))).map(e => e.path).sort(), paths.sort());
});

test('deep sampling covers monorepo modules, fills unused slots, and keeps AI evidence bounded', async () => {
  const paths = ['AGENTS.md', ...['a', 'b', 'c'].flatMap(module => Array.from({ length: 100 }, (_, i) => `packages/${module}/src/file-${String(i).padStart(3, '0')}.ts`)), 'sitework/check.py'];
  const entries = paths.map(path => ({ path, type: 'blob', size: 9000 }));
  const selected = chooseFiles(entries, { depth: 'deep' });
  assert.equal(selected.length, 180);
  for (const module of ['a', 'b', 'c']) assert.ok(selected.filter(f => f.path.startsWith(`packages/${module}/`)).length >= 50);
  assert.ok(selected.some(f => f.path === 'sitework/check.py'));
  assert.equal(chooseFiles(entries).length, 60);
  const sha = 'b'.repeat(40);
  const request = async path => path === '/repos/a/b' ? { full_name: 'a/b', default_branch: 'main' } : path.includes('/commits/') ? { sha } : path.includes('/git/trees/') ? { tree: entries } : path.includes('/contents/') ? { encoding: 'base64', content: Buffer.from('context\n'.repeat(1200)).toString('base64') } : { workflow_runs: [] };
  const snapshot = await collectRepository('https://github.com/a/b', { request, depth: 'deep' });
  assert.equal(snapshot.coverage.limit, 180); assert.equal(snapshot.coverage.eligibleFiles, 302);
  assert.equal(snapshot.coverage.notSelected, 122); assert.equal(snapshot.files.length, 180);
  const prepared = prepareReview(snapshot);
  assert.ok(prepared.files.length <= 60); assert.ok(prepared.files.length > 0);
  assert.ok(prepared.files.reduce((n, f) => n + f.content.length, 0) <= 45000);
  assert.ok(prepared.prompt.length <= 98000);
  for (const module of ['a', 'b', 'c']) assert.ok(prepared.files.some(f => f.path.startsWith(`packages/${module}/`)));
});

test('rate-limited file collection stops queued requests and reports incomplete inspection', async () => {
  const sha = 'b'.repeat(40); let reads = 0;
  const request = async path => {
    if (path === '/repos/a/b') return { full_name: 'a/b', default_branch: 'main' };
    if (path.includes('/commits/')) return { sha };
    if (path.includes('/git/trees/')) return { tree: Array.from({ length: 30 }, (_, i) => ({ path: `src/file${i}.ts`, type: 'blob', size: 20 })) };
    if (path.includes('/contents/')) { reads++; throw Object.assign(new Error('GitHub rate limit reached.'), { status: 429 }); }
    throw new Error('No more API requests should start after a rate limit.');
  };
  const result = await collectRepository('https://github.com/a/b', { request, depth: 'deep' });
  assert.ok(reads <= 4); assert.equal(result.files.length, 0);
  assert.equal(result.coverage.skipped.length, 30);
  assert.match(result.coverage.stoppedReason, /GitHub/); assert.equal(result.ci.available, false);
});

test('selection reserves configuration, test, and source evidence among many documents', () => {
  const names = [...Array.from({ length: 30 }, (_, i) => `docs/${i}.md`), ...Array.from({ length: 20 }, (_, i) => `tests/${i}.test.js`), 'src/main.ts', 'tsconfig.json', 'eslint.config.mjs', 'vitest.config.ts', 'AGENTS.md'];
  const selected = chooseFiles(names.map(path => ({ path, type: 'blob', size: 20 })));
  assert.ok(selected.length <= LIMITS.files);
  for (const path of ['src/main.ts', 'tsconfig.json', 'eslint.config.mjs', 'vitest.config.ts']) assert.ok(selected.some(e => e.path === path));
  assert.equal(selected.filter(e => e.path.startsWith('tests/')).length, 20, 'Unused category slots are filled without removing reserved evidence');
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

test('recognized lockfiles larger than 128 KiB are inspected via bounded prefix without admitting oversized source files', async () => {
  const sha = 'c'.repeat(40), blobSha = 'd'.repeat(40);
  const bigLock = '{\n  "name": "app",\n  "lockfileVersion": 3,\n  "packages": {\n    "": { "dependencies": { "x": "1.0.0" } },\n    "node_modules/x": { "version": "1.0.0" }' + ',\n    "node_modules/y": { "version": "1.0.0" }'.repeat(5000) + '\n  }\n}';
  assert.ok(Buffer.byteLength(bigLock) > LIMITS.fileBytes);
  const request = async path => {
    if (path === '/repos/a/b') return { full_name: 'a/b', default_branch: 'main' };
    if (path.includes('/commits/')) return { sha };
    if (path.includes('/git/trees/')) return { tree: [{ path: 'package-lock.json', type: 'blob', sha: blobSha, size: Buffer.byteLength(bigLock) }, { path: 'src/huge.js', type: 'blob', sha: 'e'.repeat(40), size: 300000 }] };
    if (path.includes('/contents/package-lock.json') || path.includes(`/git/blobs/${blobSha}`)) return { encoding: 'base64', content: Buffer.from(bigLock).toString('base64') };
    if (path.includes('/actions/runs')) return { workflow_runs: [] };
    throw new Error(`Unexpected request: ${path}`);
  };
  const result = await collectRepository('https://github.com/a/b', { request });
  assert.equal(result.files.length, 1);
  assert.equal(result.files[0].path, 'package-lock.json');
  assert.equal(result.files[0].truncated, true);
  assert.equal(result.files[0].content.length, LIMITS.excerptChars);
  assert.equal(result.coverage.oversizedFiles, 1);
});

test('empty repository with missing default_branch throws friendly empty-repo error', async () => {
  await assert.rejects(
    collectRepository('https://github.com/a/empty', { request: async () => ({ full_name: 'a/empty', default_branch: null }) }),
    /Empty repositories cannot be audited yet/
  );
});

test('GraphQL blob batching fetches files in batches via variables, falls back cleanly, and respects identity-scoped cache', async () => {
  const sha = 'f'.repeat(40);
  let gqlCalls = 0, treeCalls = 0;
  const entries = Array.from({ length: 45 }, (_, i) => ({ path: `src/mod${i}.js`, type: 'blob', size: 20 }));
  entries.push({ path: 'src/bin.js', type: 'blob', size: 20 });
  const request = async path => {
    if (path === '/repos/a/b') return { full_name: 'a/b', default_branch: 'main', private: true };
    if (path.includes('/commits/')) return { sha };
    if (path.includes('/git/trees/')) { treeCalls++; return { tree: entries }; }
    if (path.includes('/actions/runs')) return { workflow_runs: [] };
    throw new Error(`REST /contents should not be called when GraphQL succeeds: ${path}`);
  };
  request.identity = { isAuthenticated: true, login: 'alice', host: 'github.com' };
  request.getIdentity = async () => request.identity;
  request.graphql = async (query, variables) => {
    gqlCalls++;
    assert.ok(query.includes('$e0: String!'));
    const repoObj = {};
    for (const [k, v] of Object.entries(variables)) {
      if (!k.startsWith('e')) continue;
      const idx = k.slice(1);
      repoObj[`f${idx}`] = v.endsWith('bin.js') ? { byteSize: 20, isBinary: true, text: null } : { byteSize: 20, isBinary: false, text: `export const x = ${idx};\n` };
    }
    return { data: { repository: repoObj } };
  };
  const cache = new Map();
  const first = await collectRepository('https://github.com/a/b', { request, cache });
  assert.equal(gqlCalls, 2);
  assert.equal(first.files.length, 45);
  assert.equal(first.coverage.skipped.length, 1);
  const second = await collectRepository('https://github.com/a/b', { request, cache });
  assert.equal(treeCalls, 1);
  assert.equal(gqlCalls, 2);
  assert.equal(second.files.length, 45);
  request.identity = { isAuthenticated: true, login: 'bob', host: 'github.com' };
  const third = await collectRepository('https://github.com/a/b', { request, cache });
  assert.equal(treeCalls, 2);
  assert.equal(third.files.length, 45);
});

test('sampling ignores README images, preserves src/build, excludes target/.venv, and includes modern agent rules', () => {
  const paths = ['README.md', 'README_banner.png', 'src/build/index.js', 'build/output.js', 'target/debug/app.rs', '.venv/lib/x.py', 'CODEX.md', '.windsurfrules', '.clinerules', 'SKILL.md', 'packages/ui/docs/guide.md', 'app.csproj', 'build.gradle.kts', 'deno.json', 'bun.lock'];
  const selected = chooseFiles(paths.map(path => ({ path, type: 'blob', mode: '100644', size: 100 }))).map(e => e.path);
  assert.ok(selected.includes('README.md'));
  assert.ok(!selected.includes('README_banner.png'));
  assert.ok(selected.includes('src/build/index.js'));
  assert.ok(!selected.includes('build/output.js'));
  assert.ok(!selected.includes('target/debug/app.rs'));
  assert.ok(!selected.includes('.venv/lib/x.py'));
  for (const p of ['CODEX.md', '.windsurfrules', '.clinerules', 'SKILL.md', 'packages/ui/docs/guide.md', 'app.csproj', 'build.gradle.kts', 'deno.json', 'bun.lock']) {
    assert.ok(selected.includes(p), p);
  }
});

test('collectRepository supports owner/repo shorthand, /tree/<branch>/<subpath>, and GHES allowedHosts', async () => {
  const sha = 'a'.repeat(40);
  const calls = [];
  const request = async path => {
    calls.push(path);
    if (path === '/repos/org/mono') return { full_name: 'org/mono', default_branch: 'main', private: false };
    if (path === '/repos/org/mono/commits/feat%2Fpackages%2Fweb') throw Object.assign(new Error('not found'), { status: 404 });
    if (path === '/repos/org/mono/commits/feat') return { sha };
    if (path.includes('/git/trees/')) return {
      truncated: false,
      tree: [
        { path: 'AGENTS.md', type: 'blob', size: 20 },
        { path: 'packages/web/package.json', type: 'blob', size: 30 },
        { path: 'packages/api/package.json', type: 'blob', size: 30 },
      ],
    };
    if (path.includes('/contents/')) return { encoding: 'base64', content: Buffer.from('{"name":"web"}').toString('base64') };
    if (path.includes('/actions/runs')) return { workflow_runs: [] };
    throw new Error(`Unexpected: ${path}`);
  };
  const snap = await collectRepository('https://github.corp.example.com/org/mono/tree/feat/packages/web', { request, allowedHosts: ['github.corp.example.com'] });
  assert.equal(snap.repository.host, 'github.corp.example.com');
  assert.equal(snap.repository.url, 'https://github.corp.example.com/org/mono');
  assert.equal(snap.repository.branch, 'feat');
  assert.equal(snap.repository.subpath, 'packages/web');
  assert.deepEqual(snap.files.map(f => f.path).sort(), ['AGENTS.md', 'packages/web/package.json']);
});
