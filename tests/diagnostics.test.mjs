import test from 'node:test';
import assert from 'node:assert/strict';
import { createDiagnostics, diagnosticError } from '../src/diagnostics.mjs';
import { applyReview, prepareReview } from '../src/review.mjs';
import { auditSnapshot } from '../src/audit.mjs';
import { startServer } from './helpers/server.mjs';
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
test('score diagnostics preserve fractional arithmetic and bounded risk validation details', () => {
  const logs = createDiagnostics();
  logs.record('audit.score', { basePoints: 84.5, deductionTotal: 1, ceiling: 74, ceilingReduction: 9.5, finalScore: 74, riskUnknownCount: 2, rawPrompt: 'private' });
  logs.record('audit.deduction', { criterion: 'stale-guidance', points: 1, offset: 4, attribution: 'supported' });
  const entries = logs.snapshot().entries;
  assert.equal(entries[0].basePoints, 84.5); assert.equal(entries[0].ceilingReduction, 9.5);
  assert.equal(entries[0].riskUnknownCount, 2); assert.equal(entries[1].offset, 4);
  assert.equal(JSON.stringify(entries).includes('private'), false);
  const error = diagnosticError({ code:'REVIEW_RISK', message:'Invalid risk', validation:{section:'riskChecks',criterion:'stale-guidance',invalidFields:['corroboration','attribution'],raw:'private'} });
  assert.equal(error.code,'REVIEW_RISK'); assert.equal(error.validation.section,'riskChecks');
  assert.deepEqual(error.validation.invalidFields,['corroboration','attribution']);
});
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
  assert.deepEqual(data.entries.map(e => e.event), ['session.started', 'audit.started', 'audit.progress', 'audit.failed', 'page.loaded']);
  const failure = data.entries.find(entry => entry.event === 'audit.failed');
  assert.equal(failure.stage, 'tree'); assert.equal(failure.code, 'ENOTFOUND');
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

test('AI response failures identify validation, model, attempt, response size, and the reason in exported logs', async t => {
  const parent = { rpc: { model: { list: async () => ({ list: [{ id: 'test-model', provider: { kind: 'copilot' } }] }) } } };
  const snapshot = { repository: { fullName: 'private-owner/private-repo', url: 'https://github.com/private-owner/private-repo', sha: 'a'.repeat(40) }, entries: [], files: [], coverage: { treeComplete: true, skipped: [] }, ci: { available: false, runs: [] } };
  const response = '{"summary":"PRIVATE-MODEL-CONTENT",';
  const server = await startServer({ parent, settingsStore: store(), collect: async () => snapshot, review: async () => response }); t.after(() => server.close());
  await fetch(`${server.url}api/models`);
  await post(server, 'audit', { url: 'https://github.com/private-owner/private-repo', ai: true, model: 'test-model' });
  assert.equal((await settle(server)).report.review.state, 'failed');
  const data = await logsFor(server), failure = data.entries.find(e => e.event === 'review.failed');
  assert.equal(failure.stage, 'review-validation');
  assert.equal(failure.model, 'test-model'); assert.equal(failure.attempt, 2);
  assert.equal(failure.code, 'REVIEW_JSON'); assert.match(failure.error.message, /JSON/);
  assert.ok(data.entries.some(e => e.event === 'review.response' && e.responseChars === response.length));
  assert.equal(data.entries.at(-1).reviewState, 'failed');
  for (const sensitive of ['PRIVATE-MODEL-CONTENT', 'private-owner', 'private-repo']) assert.equal(JSON.stringify(data).includes(sensitive), false);
});

test('validation diagnostics identify the criterion and rejected fields without copying model content', () => {
  const snapshot = { repository: { fullName: 'a/b', url: 'https://github.com/a/b', sha: 'a'.repeat(40) }, entries: [], files: [], coverage: { treeComplete: true, skipped: [] }, ci: { available: false, runs: [] } };
  const raw = JSON.stringify({ summary: 'Example', findings: [], scoreChecks: [{ id: 'instruction-quality', status: 'PRIVATE-INVALID-STATUS', reason: 'Example', citations: [] }] });
  const result = applyReview(auditSnapshot(snapshot), prepareReview(snapshot), raw, 'test-model');
  const logs = createDiagnostics(); logs.record('review.item-rejected', { error: result.review.rejectedItems[0] });
  const entry = logs.snapshot().entries[0];
  assert.deepEqual(entry.error.validation, { section: 'scoreChecks', index: 0, criterion: 'instruction-quality', invalidFields: ['status'] });
  assert.equal(JSON.stringify(entry).includes('PRIVATE-INVALID-STATUS'), false);
  entry.error.validation.invalidFields.push('tampered'); assert.deepEqual(logs.snapshot().entries[0].error.validation.invalidFields, ['status']);
});

test('diagnostic error text redacts credentials, locations, structured payloads, and bounded causes', () => {
  assert.equal(diagnosticError(new SyntaxError('Unexpected token while importing the SDK module')).message, 'Unexpected token while importing the SDK module');
  const error = Object.assign(new Error('Provider request failed token=secret-value Bearer secret-header https://private.example "private quoted data" C:\\private\\source.js'), { code: 'ECONNRESET', status: 503, cause: new Error('Provider error {"prompt":"private model text"}') });
  const logs = createDiagnostics(); logs.record('review.failed', { error });
  const entry = logs.snapshot().entries[0], text = JSON.stringify(entry);
  assert.equal(entry.error.code, 'ECONNRESET'); assert.equal(entry.error.status, 503);
  assert.match(entry.error.message, /Provider request failed/);
  for (const secret of ['secret-value', 'secret-header', 'private.example', 'private quoted data', 'source.js', 'private model text']) assert.equal(text.includes(secret), false);
  assert.ok(text.length < 2000);
});

test('section diagnostics distinguish wrong types from excessive counts without copying values', () => {
  const snapshot = { repository: { fullName: 'a/b', url: 'https://github.com/a/b', sha: 'a'.repeat(40) }, entries: [], files: [], coverage: { treeComplete: true, skipped: [] }, ci: { available: false, runs: [] } };
  for (const [findings, expected] of [
    ['PRIVATE-MODEL-CONTENT', { section: 'findings', actualType: 'string', reason: 'wrong-type', actualChars: 21 }],
    [Array(13).fill(null), { section: 'findings', actualType: 'array', reason: 'too-many', actualCount: 13, limit: 12 }],
  ]) {
    const report = applyReview(auditSnapshot(snapshot), prepareReview(snapshot), JSON.stringify({ summary: 'Example', findings }), 'test-model');
    const logs = createDiagnostics(); logs.record('review.item-rejected', { error: report.review.rejectedItems[0] });
    assert.deepEqual(logs.snapshot().entries[0].error.validation, expected);
    assert.equal(JSON.stringify(logs.snapshot()).includes('PRIVATE-MODEL-CONTENT'), false);
  }
});

test('provider failures retain numeric RPC codes and the SDK stage after successful cleanup', async t => {
  const parent = { rpc: { model: { list: async () => ({ list: [{ id: 'test-model', provider: { kind: 'copilot' } }] }) } } };
  const snapshot = { repository: { fullName: 'a/b', url: 'https://github.com/a/b', sha: 'a'.repeat(40) }, entries: [], files: [], coverage: { treeComplete: true, skipped: [] }, ci: { available: false, runs: [] } };
  const server = await startServer({ parent, settingsStore: store(), collect: async () => snapshot, review: async (_parent, _model, _prompt, { onDiagnostic }) => {
    const error = Object.assign(new Error('Provider rate limit exceeded'), { code: -32000, status: 429 });
    onDiagnostic({ stage: 'sdk-generate', outcome: 'failed', error, elapsedMs: 54000, timeoutMs: 180000 });
    onDiagnostic({ stage: 'sdk-cleanup', outcome: 'complete', elapsedMs: 10 });
    throw error;
  } }); t.after(() => server.close());
  await fetch(`${server.url}api/models`); await post(server, 'audit', { url: 'https://github.com/a/b', ai: true, model: 'test-model' });
  const state = await settle(server);
  assert.equal(state.phase, 'complete'); assert.equal(state.report.review.state, 'failed');
  const failure = (await logsFor(server)).entries.find(e => e.event === 'review.failed');
  assert.equal(failure.stage, 'sdk-generate'); assert.equal(failure.error.code, -32000); assert.equal(failure.error.status, 429);
  assert.equal(failure.error.message, 'Provider rate limit exceeded');
});

test('redaction preserves English contractions, handles case-insensitive logins and expanded credentials/URIs, and preserves first failure stage on cleanup error', async t => {
  const err = diagnosticError(new Error("Couldn't connect for alicecorp to postgres://u:p@db.internal/x with AKIA1234567890ABCDEF and \\\\fileserver\\share\\a.txt, don't retry"), ['AliceCorp']);
  assert.match(err.message, /Couldn't connect/);
  assert.match(err.message, /don't retry/);
  for (const leak of ['alicecorp', 'db.internal', 'AKIA1234567890ABCDEF', 'fileserver']) assert.equal(err.message.includes(leak), false, leak);
  const parent = { rpc: { model: { list: async () => ({ list: [{ id: 'test-model', provider: { kind: 'copilot' } }] }) } } };
  const snapshot = { repository: { fullName: 'a/b', url: 'https://github.com/a/b', sha: 'a'.repeat(40) }, entries: [], files: [], coverage: { treeComplete: true, skipped: [] }, ci: { available: false, runs: [] } };
  const server = await startServer({ parent, settingsStore: store(), collect: async () => snapshot, review: async (_parent, _model, _prompt, { onDiagnostic }) => {
    const genErr = Object.assign(new Error('Upstream timeout'), { status: 504 });
    onDiagnostic({ stage: 'sdk-generate', outcome: 'failed', error: diagnosticError(genErr) });
    onDiagnostic({ stage: 'sdk-cleanup', outcome: 'failed', error: diagnosticError(new Error('Cleanup busy')) });
    throw Object.assign(new Error('Temporary review data may remain.'), { code: 'REVIEW_CLEANUP' });
  } }); t.after(() => server.close());
  await fetch(`${server.url}api/models`);
  await post(server, 'audit', { url: 'https://github.com/a/b', ai: true, model: 'test-model' });
  await settle(server);
  const failure = (await logsFor(server)).entries.find(e => e.event === 'review.failed');
  assert.equal(failure.stage, 'sdk-generate');
  assert.equal(failure.error.status, 504);
  for (let i = 0; i < 30; i++) await post(server, 'client-error', {});
  assert.equal((await logsFor(server)).entries.filter(e => e.event === 'client.failed').length, 20);
});
