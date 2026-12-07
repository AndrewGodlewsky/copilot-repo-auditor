import test from 'node:test';
import assert from 'node:assert/strict';
import { createPluginUpdater } from '../src/plugin-update.mjs';
import { startServer } from './helpers/server.mjs';
import { registerCanvas } from '../src/canvas.mjs';
import { createDiagnostics } from '../src/diagnostics.mjs';

function fixture({ installed = '0.9.3', latest = '0.10.2', failRefresh = false, failInstall = false, hold } = {}) {
  const calls = [];
  const parent = { rpc: { plugins: {
    list: async () => ({ plugins: [{ name: 'copilot-repo-auditor', marketplace: 'copilot-repo-auditor', version: installed }] }),
    marketplaces: { refresh: async input => { calls.push(['refresh', input]); await hold; return { results: [{ name: 'copilot-repo-auditor', success: !failRefresh }] }; } },
    checkUpdate: async input => { calls.push(['check', input]); return { updateAvailable: installed !== latest, installedVersion: installed, latestVersion: latest }; },
    update: async input => { calls.push(['update', input]); if (failInstall) throw new Error('Install failed at C:\\private\\plugins'); installed = latest; return { newVersion: installed, warnings: [] }; },
  } } };
  return { parent, calls };
}

test('Refresh asks the host to refresh and update only this plugin; running version stays truthful', async () => {
  const f = fixture(), events = [];
  const updater = createPluginUpdater(f.parent, { runningVersion: '0.9.3', record: (event, detail) => events.push({ event, detail }) });
  updater.start(); await updater.settled();
  assert.deepEqual(f.calls, [['refresh', { name: 'copilot-repo-auditor' }], ['check', { name: 'copilot-repo-auditor', marketplace: 'copilot-repo-auditor' }], ['update', { name: 'copilot-repo-auditor@copilot-repo-auditor' }]]);
  assert.equal(updater.snapshot().state, 'restart-required');
  assert.equal(updater.snapshot().runningVersion, '0.9.3'); assert.equal(updater.snapshot().installedVersion, '0.10.2');
  assert.match(updater.snapshot().message, /new Copilot session/); assert.equal(events.at(-1).event, 'plugin.update-complete');
});

test('current plugins are not reinstalled and unavailable hosts give manual update guidance', async () => {
  const f = fixture({ installed: '0.10.2' }), updater = createPluginUpdater(f.parent, { runningVersion: '0.10.2' });
  updater.start(); await updater.settled(); assert.equal(updater.snapshot().state, 'current'); assert.equal(f.calls.length, 2);
  for (const parent of [undefined, { rpc: {} }]) {
    const unsupported = createPluginUpdater(parent); unsupported.start();
    assert.equal(unsupported.snapshot().state, 'unavailable'); assert.equal(unsupported.busy, false);
  }
});

test('refresh failures and incomplete installs never claim a current or activated version', async () => {
  for (const options of [{ failRefresh: true }, { failInstall: true }]) {
    const f = fixture(options), updater = createPluginUpdater(f.parent);
    updater.start(); await updater.settled(); assert.equal(updater.snapshot().state, 'failed');
  }
  const f = fixture(); f.parent.rpc.plugins.update = async () => ({ newVersion: '0.10.2' });
  const updater = createPluginUpdater(f.parent); updater.start(); await updater.settled(); assert.equal(updater.snapshot().state, 'failed');
});

test('active work defers updates and repeated refresh clicks share one update operation', async () => {
  let finish; const hold = new Promise(resolve => { finish = resolve; });
  const f = fixture({ hold }), updater = createPluginUpdater(f.parent);
  updater.start({ busy: true }); assert.equal(updater.snapshot().state, 'deferred'); assert.equal(f.calls.length, 0);
  updater.start(); updater.start(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.calls.length, 1); assert.equal(updater.busy, true);
  finish(); await updater.settled(); assert.equal(f.calls.filter(([method]) => method === 'update').length, 1);
});

test('refresh route is same-origin, starts an update, and blocks new audits until it settles', async t => {
  let finish; const hold = new Promise(resolve => { finish = resolve; }); t.after(() => finish());
  const f = fixture({ hold, latest: '99.0.0' }), server = await startServer({ parent: f.parent }); t.after(() => server.close());
  const post = (route, origin) => fetch(`${server.url}api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: '{}' });
  assert.equal((await post('plugin-refresh', 'https://evil.test')).status, 403);
  assert.equal(f.calls.length, 0);
  assert.equal((await post('plugin-refresh')).status, 202);
  assert.equal((await post('audit')).status, 409);
  assert.equal((await (await fetch(`${server.url}api/state`)).json()).pluginUpdate.state, 'checking');
  finish();
  for (let i = 0; i < 50; i++) {
    const state = await (await fetch(`${server.url}api/state`)).json();
    if (state.pluginUpdate.state === 'restart-required') return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail('Update did not finish');
});

test('refresh during an audit defers installation without cancelling the audit', async t => {
  const f = fixture(); let aborted = false;
  const server = await startServer({ parent: f.parent, collect: async (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => { aborted = true; reject(signal.reason); }, { once: true })) }); t.after(() => server.close());
  const post = (route, data) => fetch(`${server.url}api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  assert.equal((await post('audit', { url: 'https://github.com/a/b', ai: false })).status, 202);
  assert.equal((await post('plugin-refresh', {})).status, 202);
  const state = await (await fetch(`${server.url}api/state`)).json();
  assert.equal(state.phase, 'inspecting'); assert.equal(state.pluginUpdate.state, 'deferred');
  assert.equal(f.calls.length, 0); assert.equal(aborted, false);
});

test('closing and reopening a canvas drains the host update before allowing a new audit', async t => {
  let finish, canvas;
  const hold = new Promise(resolve => { finish = resolve; });
  const f = fixture({ hold, latest: '99.0.0' });
  const session = { ...f.parent, sessionId: 'test-session' };
  const extension = await registerCanvas({ createCanvas: options => { canvas = options; return options; }, joinSession: async () => session, serve: options => startServer({ ...options, collect: async () => { assert.equal(f.calls.filter(([method]) => method === 'update').length, 1); throw new Error('End of collection fixture'); } }) });
  t.after(async () => { finish(); await extension.dispose(); });
  const ctx = { instanceId: 'repo-auditor', sessionId: session.sessionId };
  const first = await canvas.open(ctx);
  await fetch(`${first.url}api/plugin-refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const closing = canvas.onClose(ctx); let reopened = false;
  const next = canvas.open(ctx).then(result => { reopened = true; return result; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reopened, false); assert.equal(f.calls.some(([method]) => method === 'update'), false);
  finish(); await closing;
  const second = await next;
  assert.equal((await fetch(`${second.url}api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://github.com/a/b', ai: false }) })).status, 202);
  assert.equal(f.calls.filter(([method]) => method === 'update').length, 1);
});

test('structured SDK failure reasons and known versions reach redacted update diagnostics', async () => {
  for (const stage of ['refresh', 'check']) {
    const f = fixture(), logs = createDiagnostics();
    const reason = 'Authentication expired token=secret-value https://private.example';
    if (stage === 'refresh') f.parent.rpc.plugins.marketplaces.refresh = async () => ({ results: [{ name: 'copilot-repo-auditor', success: false, error: reason }] });
    else f.parent.rpc.plugins.checkUpdate = async () => ({ updateAvailable: false, latestVersion: '99.0.0', error: reason });
    const updater = createPluginUpdater(f.parent, { record: (event, details) => logs.record(event, details) });
    updater.start(); await updater.settled();
    const failure = logs.snapshot().entries.at(-1);
    assert.equal(failure.event, 'plugin.update-failed'); assert.equal(failure.installedVersion, '0.9.3');
    if (stage === 'check') assert.equal(failure.latestVersion, '99.0.0');
    assert.match(failure.error.cause.message, /Authentication expired/);
    assert.doesNotMatch(JSON.stringify(logs.snapshot()), /secret-value|private\.example/);
    assert.doesNotMatch(updater.snapshot().message, /Authentication expired|secret-value/);
  }
});

test('hung plugin update RPC times out cleanly and cancel aborts immediately without deadlocking', async () => {
  const hung = { rpc: { plugins: { list: () => new Promise(() => {}), marketplaces: { refresh: () => new Promise(() => {}) }, checkUpdate: () => new Promise(() => {}), update: () => new Promise(() => {}) } } };
  const timed = createPluginUpdater(hung, { timeoutMs: 25 });
  timed.start();
  await timed.settled();
  assert.equal(timed.snapshot().state, 'failed');
  assert.equal(timed.busy, false);
  const cancelled = createPluginUpdater(hung, { timeoutMs: 30000 });
  cancelled.start();
  cancelled.cancel();
  await cancelled.settled();
  assert.equal(cancelled.snapshot().state, 'failed');
  assert.equal(cancelled.busy, false);
});

test('passive startup update check records availableVersion without installing or blocking audits', async () => {
  const f = fixture({ latest: '99.1.0' });
  const updater = createPluginUpdater(f.parent, { runningVersion: '0.13.1' });
  updater.checkPassive();
  assert.equal(updater.busy, false);
  await updater.settled();
  assert.equal(updater.snapshot().availableVersion, '99.1.0');
  assert.equal(f.calls.some(([method]) => method === 'update'), false);
});

test('updater supports custom marketplace names and triggers update whenever latestVersion differs from installed', async () => {
  let installed = '0.14.0';
  const calls = [];
  const parent = {
    rpc: {
      plugins: {
        list: async () => ({ plugins: [{ name: 'copilot-repo-auditor', marketplace: 'custom-marketplace', version: installed }] }),
        marketplaces: { refresh: async input => { calls.push(['refresh', input]); return { results: [{ name: 'custom-marketplace', success: true }] }; } },
        checkUpdate: async input => { calls.push(['check', input]); return { updateAvailable: false, installedVersion: installed, latestVersion: '0.15.0' }; },
        update: async input => { calls.push(['update', input]); installed = '0.15.0'; return { newVersion: installed, warnings: [] }; },
      },
    },
  };
  const updater = createPluginUpdater(parent, { runningVersion: '0.14.0' });
  updater.start();
  await updater.settled();
  assert.deepEqual(calls, [
    ['refresh', { name: 'custom-marketplace' }],
    ['check', { name: 'copilot-repo-auditor', marketplace: 'custom-marketplace' }],
    ['update', { name: 'copilot-repo-auditor@custom-marketplace' }],
  ]);
  assert.equal(updater.snapshot().state, 'restart-required');
  assert.equal(updater.snapshot().installedVersion, '0.15.0');
});
