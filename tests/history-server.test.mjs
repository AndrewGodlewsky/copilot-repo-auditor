import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { startServer } from '../src/server.mjs';
import { createHistoryStore } from '../src/history.mjs';
import { DEFAULT_PREFERENCES } from '../src/preferences.mjs';

const snapshot = () => ({ repository: { fullName: 'example/history', url: 'https://github.com/example/history', sha: 'a'.repeat(40), branch: 'main', private: true }, entries: [], files: [], ci: { available: false, runs: [] }, coverage: { treeComplete: true, skipped: [], limit: 40 }, capturedAt: new Date().toISOString() });
const settingsStore = { load: async () => ({ settings: { ...DEFAULT_PREFERENCES }, warning: '' }) };
const parent = { rpc: { model: { list: async () => ({ list: [{ id: 'fixture', provider: { kind: 'copilot' } }] }) } } };
const post = (server, path, input = {}) => fetch(`${server.url}api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
async function settled(server) {
  for (let i = 0; i < 150; i++) {
    const state = await (await fetch(`${server.url}api/state`)).json();
    if (!['inspecting', 'reviewing'].includes(state.phase) && state.history?.state !== 'saving') return state;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('Audit did not finish');
}
async function storeFor(t) {
  const path = await mkdtemp(join(tmpdir(), 'auditor-history-server-'));
  assert.ok(relative(tmpdir(), path).startsWith('auditor-history-server-'));
  t.after(() => rm(path, { recursive: true, force: true })); return createHistoryStore(path);
}

test('real scans persist once, download identical HTML after restart, and removal is same-origin', async t => {
  const historyStore = await storeFor(t), first = await startServer({ historyStore, settingsStore, collect: async () => snapshot() }); t.after(() => first.close());
  assert.equal((await post(first, 'audit', { url: 'https://github.com/example/history', ai: false })).status, 202);
  const state = await settled(first); assert.equal(state.history.state, 'saved');
  const current = await fetch(`${first.url}api/export.html`); assert.equal(current.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.match(current.headers.get('content-disposition'), /attachment/);
  const html = await current.text(); assert.ok(html.includes('example/history'));
  await first.close();
  const next = await startServer({ historyStore, settingsStore }); t.after(() => next.close());
  const history = await (await fetch(`${next.url}api/history`)).json(); assert.equal(history.entries.length, 1);
  const item = history.entries[0]; assert.equal(item.id, state.history.id); assert.equal(item.score, state.report.score.value);
  assert.equal(await (await fetch(`${next.url}api/history/${item.id}.html`)).text(), html);
  assert.equal((await fetch(`${next.url}api/history`, { headers: { Origin: 'https://evil.test' } })).status, 403);
  assert.equal((await fetch(`${next.url}api/history/${item.id}.html`, { headers: { Origin: 'https://evil.test' } })).status, 403);
  assert.equal((await fetch(`${next.url}api/history/remove`, { method: 'POST', headers: { Origin: 'https://evil.test', 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id }) })).status, 403);
  assert.equal((await post(next, 'history/remove', { id: '../settings.json' })).status, 400);
  assert.equal((await post(next, 'history/remove', { id: item.id })).status, 200);
  assert.equal((await fetch(`${next.url}api/history/${item.id}.html`)).status, 404);
  assert.equal((await (await fetch(`${next.url}api/history`)).json()).entries.length, 0);
});

test('AI failure archives partial results and demos do not create history entries', async t => {
  const historyStore = await storeFor(t), server = await startServer({ historyStore, settingsStore, parent, collect: async () => snapshot(), review: async () => { throw new Error('Fixture generation failed'); } }); t.after(() => server.close());
  await fetch(`${server.url}api/models`); await post(server, 'audit', { url: 'https://github.com/example/history', ai: true, model: 'fixture' });
  const state = await settled(server); assert.equal(state.history.state, 'saved');
  const history = await (await fetch(`${server.url}api/history`)).json(); assert.equal(history.entries.length, 1);
  assert.equal(history.entries[0].reviewState, 'failed'); assert.equal(history.entries[0].provisional, true);
  assert.match(await (await fetch(`${server.url}api/history/${history.entries[0].id}.html`)).text(), /AI review failed/);
  await post(server, 'demo'); assert.equal((await (await fetch(`${server.url}api/history`)).json()).entries.length, 1);
});

test('saving failure is visible and logged while the live report remains downloadable', async t => {
  const server = await startServer({ settingsStore, historyStore: { save: async () => { throw Object.assign(new Error('Write denied'), { code: 'EACCES' }); } }, collect: async () => snapshot() }); t.after(() => server.close());
  await post(server, 'audit', { url: 'https://github.com/example/history', ai: false });
  const state = await settled(server); assert.equal(state.phase, 'complete'); assert.equal(state.history.state, 'failed');
  assert.match(state.history.error, /could not be saved/i); assert.ok(state.report.score);
  assert.equal((await fetch(`${server.url}api/export.html`)).status, 200);
  const logs = await (await fetch(`${server.url}api/logs`)).json(); assert.ok(logs.entries.some(e => e.event === 'history.save-failed' && e.error.code === 'EACCES'));
});

test('closing a canvas during AI review saves the cancelled partial report before shutdown', async t => {
  const historyStore = await storeFor(t);
  let reviewStarted; const started = new Promise(resolve => { reviewStarted = resolve; });
  const server = await startServer({ historyStore, settingsStore, parent, collect: async () => snapshot(), review: async (_parent, _model, _prompt, { signal }) => new Promise((_resolve, reject) => { reviewStarted(); signal.addEventListener('abort', () => reject(signal.reason), { once: true }); }) }); t.after(() => server.close());
  await fetch(`${server.url}api/models`); await post(server, 'audit', { url: 'https://github.com/example/history', ai: true, model: 'fixture' }); await started;
  await server.close();
  const history = await historyStore.list(); assert.equal(history.entries.length, 1); assert.equal(history.entries[0].reviewState, 'cancelled');
});

test('savePrivateHistory=false skips auto-saving private repos and api/history/clear removes all saved scans', async t => {
  const historyStore = await storeFor(t);
  const noPrivate = { load: async () => ({ settings: { ...DEFAULT_PREFERENCES, savePrivateHistory: false }, warning: '' }) };
  const server = await startServer({ historyStore, settingsStore: noPrivate, collect: async () => snapshot() }); t.after(() => server.close());
  await post(server, 'audit', { url: 'https://github.com/example/history', ai: false });
  const state = await settled(server);
  assert.equal(state.history.state, 'skipped');
  assert.equal((await historyStore.list()).entries.length, 0);
  const publicServer = await startServer({ historyStore, settingsStore: noPrivate, collect: async () => ({ ...snapshot(), repository: { ...snapshot().repository, private: false } }) }); t.after(() => publicServer.close());
  await post(publicServer, 'audit', { url: 'https://github.com/example/history', ai: false });
  await settled(publicServer);
  assert.equal((await historyStore.list()).entries.length, 1);
  assert.equal((await post(publicServer, 'history/clear', {})).status, 200);
  assert.equal((await historyStore.list()).entries.length, 0);
});

test('history server serves saved report JSON and Markdown exports for interactive viewing and download', async t => {
  const historyStore = await storeFor(t), server = await startServer({ historyStore, settingsStore, collect: async () => snapshot() }); t.after(() => server.close());
  await post(server, 'audit', { url: 'https://github.com/example/history', ai: false });
  const state = await settled(server);
  const id = state.history.id;
  const viewRes = await fetch(`${server.url}api/history/${id}.json?view=1`);
  assert.equal(viewRes.status, 200);
  assert.equal(viewRes.headers.get('content-disposition'), null);
  const loadedReport = await viewRes.json();
  assert.equal(loadedReport.repository.fullName, 'example/history');
  const dlJson = await fetch(`${server.url}api/history/${id}.json`);
  assert.match(dlJson.headers.get('content-disposition'), /attachment; filename="repo-audit-example-history-/);
  const dlMd = await fetch(`${server.url}api/history/${id}.md`);
  assert.equal(dlMd.status, 200);
  assert.match(await dlMd.text(), /# Repository readiness report/);
});
