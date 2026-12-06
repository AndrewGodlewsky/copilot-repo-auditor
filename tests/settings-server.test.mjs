import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './helpers/server.mjs';
import { createSettingsStore } from '../src/settings.mjs';
import { DEFAULT_PREFERENCES } from '../src/preferences.mjs';

const parent = { rpc: { model: { list: async () => ({ list: ['model-a', 'model-b'].map(id => ({ id, provider: { kind: 'copilot' } })) }) } } };
const sample = () => ({ repository: { fullName: 'a/b', url: 'https://github.com/a/b', sha: 'b'.repeat(40), private: false, branch: 'main' }, entries: [], files: [], ci: { available: false, runs: [] }, coverage: { treeComplete: true, skipped: [], limit: 40 }, capturedAt: new Date().toISOString() });
const post = (server, route, value, origin) => fetch(`${server.url}api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(value) });
async function poll(server, predicate) {
  for (let i = 0; i < 200; i++) { const state = await (await fetch(`${server.url}api/state`)).json(); if (predicate(state)) return state; await new Promise(resolve => setTimeout(resolve, 10)); }
  throw new Error('Server did not settle');
}
async function storeFor(t) {
  const dir = await mkdtemp(join(tmpdir(), 'auditor-settings-server-')); t.after(() => rm(dir, { recursive: true, force: true }));
  return createSettingsStore(join(dir, 'settings.json'));
}
test('settings survive server restart and stay same-origin', async t => {
  const store = await storeFor(t), first = await startServer({ settingsStore: store }); t.after(() => first.close());
  const settings = { ...DEFAULT_PREFERENCES, defaultModel: 'model-b' };
  assert.equal((await post(first, 'settings', settings, 'https://evil.test')).status, 403);
  assert.equal((await post(first, 'settings', { ...settings, unexpected: true })).status, 400);
  assert.equal((await post(first, 'settings', settings)).status, 200); await first.close();
  const second = await startServer({ settingsStore: store, parent }); t.after(() => second.close());
  assert.deepEqual((await (await fetch(`${second.url}api/settings`)).json()).settings, settings);
});
test('saved defaults reach SDK review, active runs retain their model, and per-run overrides still win', async t => {
  const store = await storeFor(t); await store.save({ ...DEFAULT_PREFERENCES, defaultModel: 'model-a' });
  const received = []; let release;
  const server = await startServer({ settingsStore: store, parent, collect: async () => sample(), review: async (_, model) => {
    received.push(model); if (received.length === 1) await new Promise(resolve => { release = resolve; });
    return JSON.stringify({ summary: 'Reviewed available evidence.', findings: [] });
  } }); t.after(() => server.close());
  await fetch(`${server.url}api/models`);
  await post(server, 'audit', { url: 'https://github.com/a/b' }); await poll(server, s => s.phase === 'reviewing');
  assert.equal((await post(server, 'settings', { ...DEFAULT_PREFERENCES, defaultModel: 'model-b' })).status, 200);
  release(); const finished = await poll(server, s => s.phase === 'complete'); assert.equal(finished.report.review.model, 'model-a');
  await post(server, 'audit', { url: 'https://github.com/a/b' }); await poll(server, s => s.phase === 'complete');
  await post(server, 'audit', { url: 'https://github.com/a/b', model: 'model-a' }); await poll(server, s => s.phase === 'complete');
  assert.deepEqual(received, ['model-a', 'model-a', 'model-b', 'model-b', 'model-a', 'model-a']);
  await post(server, 'settings', { ...DEFAULT_PREFERENCES, includeCopilot: false });
  await post(server, 'audit', { url: 'https://github.com/a/b' }); await poll(server, s => s.phase === 'complete'); assert.equal(received.length, 6);
});
test('an unavailable saved model is rejected rather than silently replaced', async t => {
  const store = await storeFor(t); await store.save({ ...DEFAULT_PREFERENCES, defaultModel: 'removed-model' });
  let called = false;
  const server = await startServer({ settingsStore: store, parent, collect: async () => { called = true; } }); t.after(() => server.close());
  await fetch(`${server.url}api/models`);
  assert.equal((await post(server, 'audit', { url: 'https://github.com/a/b' })).status, 400); assert.equal(called, false);
});

test('saved inspection depth reaches collection, per-run override wins, and invalid depth never runs', async t => {
  const store = await storeFor(t); await store.save({ ...DEFAULT_PREFERENCES, inspectionDepth: 'deep', includeCopilot: false });
  const depths = [];
  const server = await startServer({ settingsStore: store, collect: async (_, { depth }) => { depths.push(depth); return sample(); } }); t.after(() => server.close());
  await post(server, 'audit', { url: 'https://github.com/a/b' }); await poll(server, s => s.phase === 'complete');
  await post(server, 'audit', { url: 'https://github.com/a/b', depth: 'standard' }); await poll(server, s => s.phase === 'complete');
  assert.equal((await post(server, 'audit', { url: 'https://github.com/a/b', depth: 'unlimited' })).status, 400);
  assert.deepEqual(depths, ['deep', 'standard']);
});
test('a stale settings read cannot replace a newer successful save', async t => {
  const original = { ...DEFAULT_PREFERENCES, defaultModel: 'model-a' }, next = { ...original, defaultModel: 'model-b' };
  let reads = 0, release, started;
  const reading = new Promise(resolve => { started = resolve; });
  const settingsStore = { load: async () => {
    if (++reads > 1) { started(); await new Promise(resolve => { release = resolve; }); }
    return { settings: original, warning: '' };
  }, save: async value => value };
  const server = await startServer({ settingsStore }); t.after(() => server.close());
  const pendingRead = fetch(`${server.url}api/settings`); await reading;
  assert.equal((await post(server, 'settings', next)).status, 200);
  release(); assert.equal((await (await pendingRead).json()).settings.defaultModel, 'model-b');
  assert.equal((await (await fetch(`${server.url}api/state`)).json()).settings.defaultModel, 'model-b');
});
