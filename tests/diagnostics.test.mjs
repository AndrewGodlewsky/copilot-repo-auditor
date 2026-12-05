import test from 'node:test';
import assert from 'node:assert/strict';
import { createDiagnostics } from '../src/diagnostics.mjs';
import { startServer } from '../src/server.mjs';
import { DEFAULT_PREFERENCES } from '../src/preferences.mjs';
import { VERSION } from '../src/releases.mjs';

test('diagnostics are bounded and only accept fixed messages and allowlisted metadata', () => {
  const logs = createDiagnostics(2);
  logs.record('session.started');
  logs.record('audit.failed', { run: 1, stage: 'files', code: 'ENOTFOUND', message: 'secret', url: 'private', status: 401 });
  logs.record('review.failed', { run: 'secret', stage: 'secret', code: 'secret', status: 'secret' });
  const snapshot = logs.snapshot();
  assert.equal(snapshot.entries.length, 2); assert.equal(snapshot.dropped, 1);
  assert.equal(snapshot.entries[0].code, 'ENOTFOUND'); assert.equal(snapshot.entries[0].run, 1);
  assert.equal(JSON.stringify(snapshot).includes('secret'), false);
  snapshot.entries[0].message = 'tampered'; assert.notEqual(logs.snapshot().entries[0].message, 'tampered');
  assert.throws(() => logs.record('untrusted message'));
  logs.clear(); assert.deepEqual(logs.snapshot().entries.map(e => e.event), ['logs.cleared']); assert.equal(logs.snapshot().dropped, 0);
});
const store = () => ({ load: async () => ({ settings: { ...DEFAULT_PREFERENCES }, warning: '' }), save: async value => value });
const post = (server, route, body = {}, origin) => fetch(`${server.url}api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) });
const logsFor = async server => (await fetch(`${server.url}api/logs`)).json();
async function settle(server) {
  for (let i = 0; i < 100; i++) {
    const state = await (await fetch(`${server.url}api/state`)).json();
    if (['complete', 'error', 'cancelled'].includes(state.phase)) return state;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('Run did not settle');
}

test('failure logs include stages and codes, exclude private errors, survive refresh, and can be exported and cleared', async t => {
  const server = await startServer({ settingsStore: store(), collect: async (_, { progress }) => {
    progress('Reading the file tree at the selected commit');
    throw Object.assign(new Error('PRIVATE-SOURCE ghp_secret_value C:/private/file'), { code: 'ENOTFOUND' });
  } }); t.after(() => server.close());
  await post(server, 'audit', { url: 'https://github.com/private-owner/private-repo', ai: false });
  assert.equal((await settle(server)).phase, 'error');
  await fetch(server.url);
  const data = await logsFor(server), text = JSON.stringify(data);
  assert.equal(data.version, VERSION);
  assert.deepEqual(data.entries.map(e => e.event), ['session.started', 'audit.started', 'audit.progress', 'audit.failed']);
  assert.equal(data.entries.at(-1).stage, 'tree'); assert.equal(data.entries.at(-1).code, 'ENOTFOUND');
  for (const secret of ['PRIVATE-SOURCE', 'ghp_secret', 'private-owner', 'private-repo', 'C:/private']) assert.equal(text.includes(secret), false);
  const exported = await fetch(`${server.url}api/logs.json`); assert.match(exported.headers.get('content-disposition'), /attachment/);
  assert.deepEqual(await exported.json(), data);
  assert.equal((await post(server, 'logs/clear', {}, 'https://evil.test')).status, 403);
  assert.equal((await fetch(`${server.url}api/logs`, { headers: { Origin: 'https://evil.test' } })).status, 403);
  await post(server, 'logs/clear'); assert.deepEqual((await logsFor(server)).entries.map(e => e.event), ['logs.cleared']);
  await post(server, 'client-error', { message: 'client-private-secret' });
  assert.equal((await logsFor(server)).entries.at(-1).event, 'client.failed');
  assert.equal(JSON.stringify(await logsFor(server)).includes('client-private-secret'), false);
});

test('experiment failures retain safe stage logs while raw report and model errors stay out of diagnostics', async t => {
  const parent = { rpc: { model: { list: async () => ({ list: ['a', 'b'].map(id => ({ id, provider: { kind: 'copilot' } })) }) } } };
  const server = await startServer({ settingsStore: store(), parent, experiment: async (_, input, { update }) => {
    update({ stage: 'inventory', trials: [], transcripts: [] });
    update({ stage: 'planning', trials: [], transcripts: [] });
    return { state: 'failed', stage: 'planning', error: 'private plan text', trials: [], transcripts: [{ prompt: 'private prompt' }], patch: null };
  } }); t.after(() => server.close());
  await fetch(`${server.url}api/models`);
  await post(server, 'experiment', { url: 'https://github.com/a/b', execute: true, model: 'a', judgeModel: 'b' });
  await settle(server);
  const data = await logsFor(server);
  assert.equal(data.entries.at(-1).event, 'experiment.failed'); assert.equal(data.entries.at(-1).stage, 'planning');
  assert.equal(JSON.stringify(data).includes('private'), false);
});
