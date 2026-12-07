import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { createHistoryStore } from '../src/history.mjs';
import { htmlReport } from '../src/html-report.mjs';
import { demoReport } from '../src/demo.mjs';

async function directory(t) {
  const path = await mkdtemp(join(tmpdir(), 'auditor-history-'));
  assert.ok(relative(tmpdir(), path).startsWith('auditor-history-'));
  t.after(() => rm(path, { recursive: true, force: true })); return path;
}
function report(date = '2026-12-06T12:00:00Z') { return { ...demoReport(), demo: false, capturedAt: date }; }

test('history persists independent scans and exact standalone HTML across store instances', async t => {
  const path = await directory(t), first = createHistoryStore(path), older = report(), newer = report('2026-12-06T13:00:00Z');
  const a = await first.save(older), b = await first.save(newer);
  const reopened = createHistoryStore(path), listed = await reopened.list();
  assert.deepEqual(listed.entries.map(e => e.id), [b.id, a.id]); assert.equal(listed.skipped, 0);
  assert.equal(listed.entries[0].score, 85); assert.equal(listed.entries[0].repository.fullName, 'example/fieldnotes');
  assert.equal(listed.entries[0].scannedAt, newer.capturedAt);
  assert.equal((await reopened.read(a.id)).html, htmlReport(older));
  await reopened.remove(a.id);
  assert.deepEqual((await first.list()).entries.map(e => e.id), [b.id]);
  await assert.rejects(reopened.read(a.id), { code: 'ENOENT' });
});

test('concurrent stores publish complete entries without overwriting or exposing staging folders', async t => {
  const path = await directory(t), a = createHistoryStore(path), b = createHistoryStore(path);
  await Promise.all([a.save(report()), b.save(report())]);
  const listed = await a.list(); assert.equal(listed.entries.length, 2);
  assert.equal(new Set(listed.entries.map(e => e.id)).size, 2);
  for (const entry of listed.entries) assert.ok((await b.read(entry.id)).html.startsWith('<!doctype html>'));
  assert.equal((await readdir(path)).some(name => name.startsWith('.tmp-')), false);
});

test('corrupt records are disclosed without hiding valid history; IDs cannot traverse paths', async t => {
  const path = await directory(t), store = createHistoryStore(path), valid = await store.save(report());
  const broken = randomUUID(); await mkdir(join(path, broken)); await writeFile(join(path, broken, 'metadata.json'), '{');
  await mkdir(join(path, '.tmp-incomplete'));
  const listed = await store.list(); assert.equal(listed.entries.length, 1); assert.equal(listed.skipped, 1);
  for (const id of ['..', '../settings.json', `${valid.id}/..`, '%2e%2e', 'C:\\private']) {
    await assert.rejects(store.read(id)); await assert.rejects(store.remove(id));
  }
  assert.equal((await store.read(valid.id)).metadata.id, valid.id);
});

test('demos and running reports are not archived; save failures leave no completed records', async t => {
  const path = await directory(t), store = createHistoryStore(path);
  await assert.rejects(store.save(demoReport()));
  const unfinished = report(); unfinished.review.state = 'running'; await assert.rejects(store.save(unfinished));
  const blocked = join(path, 'file'); await writeFile(blocked, 'not a directory');
  await assert.rejects(createHistoryStore(blocked).save(report()));
  assert.deepEqual((await store.list()).entries, []);
});

test('history migrates legacy entries, clears cleanly, and strictly validates metadata fields', async t => {
  const legacyDir = await directory(t), nextDir = await directory(t);
  const legacyStore = createHistoryStore(legacyDir);
  const saved = await legacyStore.save(report());
  const migratedStore = createHistoryStore(nextDir, { legacyDirectory: legacyDir });
  const listed = await migratedStore.list();
  assert.equal(listed.entries.length, 1);
  assert.equal(listed.entries[0].id, saved.id);
  const badId = randomUUID();
  await mkdir(join(nextDir, badId));
  await writeFile(join(nextDir, badId, 'report.html'), '<!doctype html>');
  await writeFile(join(nextDir, badId, 'metadata.json'), JSON.stringify({ ...saved, id: badId, repository: { ...saved.repository, private: 'yes' } }));
  const afterBad = await migratedStore.list();
  assert.equal(afterBad.entries.length, 1);
  assert.equal(afterBad.skipped, 1);
  assert.equal(await migratedStore.clear(), 2);
  assert.deepEqual((await migratedStore.list()).entries, []);
});

test('history persists report.json.gz alongside HTML and remains compatible with legacy HTML-only entries', async t => {
  const path = await directory(t), store = createHistoryStore(path);
  const original = report();
  const saved = await store.save(original);
  assert.equal(saved.hasReport, true);
  const loaded = await store.readReport(saved.id);
  assert.equal(loaded.report.score.value, original.score.value);
  assert.equal(loaded.report.repository.fullName, original.repository.fullName);
  // Remove report.json.gz to simulate a legacy entry
  await rm(join(path, saved.id, 'report.json.gz'));
  const legacyList = await store.list();
  assert.equal(legacyList.entries.length, 1);
  assert.ok((await store.read(saved.id)).html.startsWith('<!doctype html>'));
  await assert.rejects(() => store.readReport(saved.id), { code: 'ENOENT' });
});
