import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { isLocalRepositoryTarget, collectLocalRepository } from '../src/local-collector.mjs';
import { auditSnapshot } from '../src/audit.mjs';

const exec = promisify(execFile);

test('isLocalRepositoryTarget distinguishes local filesystem paths from URLs and owner/repo shorthand', () => {
  assert.equal(isLocalRepositoryTarget('C:\\repos\\app'), true);
  assert.equal(isLocalRepositoryTarget('/tmp/repo'), true);
  assert.equal(isLocalRepositoryTarget('./my-repo'), true);
  assert.equal(isLocalRepositoryTarget('~/code/app'), true);
  assert.equal(isLocalRepositoryTarget('owner/repo'), false);
  assert.equal(isLocalRepositoryTarget('https://github.com/owner/repo'), false);
  assert.equal(isLocalRepositoryTarget('file:///tmp/repo'), false);
  assert.equal(isLocalRepositoryTarget('\\\\server\\share\\repo'), false);
});

test('collectLocalRepository inspects a local Git repo read-only including uncommitted files and excludes .env', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'auditor-local-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await exec('git', ['init', '-b', 'main'], { cwd: dir, windowsHide: true });
  await exec('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, windowsHide: true });
  await exec('git', ['config', 'user.name', 'Test'], { cwd: dir, windowsHide: true });
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'local-app', scripts: { test: 'node --test' } }));
  await mkdir(join(dir, 'tests'));
  await writeFile(join(dir, 'tests', 'app.test.mjs'), "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('ok', () => { assert.equal(1, 1); });\n");
  await exec('git', ['add', '.'], { cwd: dir, windowsHide: true });
  await exec('git', ['commit', '-m', 'init'], { cwd: dir, windowsHide: true });
  // Uncommitted AGENTS.md + excluded .env
  await writeFile(join(dir, 'AGENTS.md'), 'Run `npm test` before submitting any pull request or code change.\n');
  await writeFile(join(dir, '.env'), 'SECRET=should_never_be_read\n');

  const snapshot = await collectLocalRepository(dir);
  assert.equal(snapshot.repository.source, 'local');
  assert.equal(snapshot.repository.branch, 'main');
  assert.equal(snapshot.repository.dirty, true);
  assert.equal(snapshot.repository.url, '');
  assert.ok(snapshot.files.some(f => f.path === 'AGENTS.md'));
  assert.ok(snapshot.files.some(f => f.path === 'package.json'));
  assert.ok(!snapshot.files.some(f => f.path === '.env'));
  const report = auditSnapshot(snapshot);
  assert.ok(report.score.value > 0);
  assert.equal(report.score.checks.find(c => c.id === 'instruction-entry').status, 'pass');
});
