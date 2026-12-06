import test from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'node:http';
import { startServer } from './helpers/server.mjs';
import { registerCanvas } from '../src/canvas.mjs';
import { RUBRIC } from '../src/score.mjs';
import { READINESS_CHECKLIST } from '../src/readiness.mjs';

test('server protects report and actions with capability URL and same-origin checks', async t => {
  const server = await startServer({ demo: true }); t.after(() => server.close());
  const origin = new URL(server.url).origin;
  assert.equal((await fetch(`${origin}/api/state`)).status, 404);
  assert.equal((await fetch(`${server.url}api/state`)).status, 200);
  assert.equal((await fetch(`${server.url}api/demo`, { method: 'POST', headers: { Origin: 'https://evil.test', 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
  const response = await fetch(server.url);
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  const report = await (await fetch(`${server.url}api/export.json`)).json();
  assert.equal(report.demo, true);
  assert.ok(report.findings.length > 0);
  // fetch synthesizes Sec-Fetch-Mode: cors; use raw HTTP to model an iframe navigation.
  const navigationStatus = await new Promise((resolve, reject) => get(server.url, { headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'iframe', 'Sec-Fetch-Mode': 'navigate' } }, response => { response.resume(); resolve(response.statusCode); }).on('error', reject));
  assert.equal(navigationStatus, 200);
  assert.equal((await fetch(`${server.url}api/state`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
});
test('server rejects invalid URLs before starting work', async t => {
  let called = false;
  const server = await startServer({ collect: async () => { called = true; } }); t.after(() => server.close());
  const response = await fetch(`${server.url}api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'http://localhost/private' }) });
  assert.equal(response.status, 400); assert.equal(called, false);
});
test('cancelling an active inspection stops work', async t => {
  const server = await startServer({ collect: async (url, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true })) }); t.after(() => server.close());
  const post = path => fetch(`${server.url}api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://github.com/a/b' }) });
  assert.equal((await post('audit')).status, 202);
  assert.equal((await post('audit')).status, 409);
  await post('cancel');
  await new Promise(r => setTimeout(r, 20));
  const state = await (await fetch(`${server.url}api/state`)).json();
  assert.equal(state.phase, 'cancelled');
});
test('canvas uses the host API and closes its server', async () => {
  let config, closed = 0, opened;
  const extension = await registerCanvas({ createCanvas: c => c, joinSession: async c => { config = c; return { sessionId: 'session', rpc: { canvas: { open: async x => { opened = x; } } } }; }, serve: async () => ({ url: 'http://127.0.0.1:1234/token/', close: async () => { closed++; } }) });
  await config.tools[0].handler(); assert.equal(opened.canvasId, 'repo-auditor');
  assert.equal((await config.canvases[0].open({ instanceId: 'test', sessionId: 'session' })).title, 'Repository Auditor');
  await assert.rejects(config.canvases[0].open({ instanceId: 'x', sessionId: 'other' }));
  await extension.dispose(); assert.equal(closed, 1);
});
const sample = () => ({ repository: { fullName: 'a/b', url: 'https://github.com/a/b', sha: 'b'.repeat(40), private: true, branch: 'main' }, authIdentity: { isAuthenticated: true, login: 'owner', host: 'github.com' }, entries: [{ path: 'AGENTS.md', type: 'blob' }], files: [{ path: 'AGENTS.md', content: 'Run npm test.' }], ci: { available: false, runs: [] }, coverage: { treeComplete: true, skipped: [], limit: 40 }, capturedAt: new Date().toISOString() });
const parent = { rpc: { model: { list: async () => ({ list: [{ id: 'test-model', provider: { kind: 'copilot' } }] }) } } };
async function poll(server, predicate) {
  for (let i = 0; i < 100; i++) { const state = await (await fetch(`${server.url}api/state`)).json(); if (predicate(state)) return state; await new Promise(r => setTimeout(r, 10)); }
  throw new Error('Audit state did not settle');
}
async function startAI(server) {
  await fetch(`${server.url}api/models`);
  assert.equal((await fetch(`${server.url}api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://github.com/a/b', ai: true, model: 'test-model' }) })).status, 202);
}
test('complete hybrid audit passes collector identity and keeps static findings', async t => {
  let passedOptions;
  const scoreChecks = RUBRIC.filter(c => c.review).map(c => ({ id: c.id, status: 'unknown', reason: 'The instruction excerpt alone cannot establish the project implementation and configuration.', citations: [] }));
  const readinessChecks = READINESS_CHECKLIST.map(c => ({ id: c.id, status: 'unknown', reason: 'The instruction excerpt alone cannot establish the project implementation and configuration.', action: 'Collect the relevant evidence.', citations: [] }));
  const server = await startServer({ parent, collect: async () => sample(), review: async (parent, model, prompt, options) => { passedOptions = options; return JSON.stringify({ summary: 'Useful instructions.', scoreChecks, readinessChecks, findings: [{ category: 'instructions', status: 'Ready', title: 'A test command is documented', detail: 'The sampled file supplies a command.', action: 'Verify it against the project.', citations: [{ path: 'AGENTS.md', line: 1 }] }] }); } }); t.after(() => server.close());
  await startAI(server); const state = await poll(server, s => s.phase === 'complete');
  assert.equal(state.report.review.state, 'complete'); assert.equal(state.report.findings.length, 6);
  assert.equal(passedOptions.privateRepository, true); assert.equal(passedOptions.sourceIdentity.login, 'owner');
});
test('review failure preserves static report and explains cleanup failure', async t => {
  const server = await startServer({ parent, collect: async () => sample(), review: async () => { throw Object.assign(new Error('Temporary review data may remain.'), { code: 'REVIEW_CLEANUP' }); } }); t.after(() => server.close());
  await startAI(server); const state = await poll(server, s => s.phase === 'complete');
  assert.equal(state.report.review.state, 'failed'); assert.equal(state.report.findings.length, 5);
  assert.match(state.report.review.error, /Temporary/);
});
test('cancelling AI review preserves the completed file report', async t => {
  const server = await startServer({ parent, collect: async () => sample(), review: async (parent, model, prompt, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true })) }); t.after(() => server.close());
  await startAI(server); await poll(server, s => s.phase === 'reviewing');
  await fetch(`${server.url}api/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const state = await poll(server, s => s.phase === 'cancelled');
  assert.equal(state.report.findings.length, 5); assert.equal(state.report.review.state, 'cancelled');
});
const experimentParent = { rpc: { model: { list: async () => ({ list: ['actor','judge'].map(id => ({id,provider:{kind:'copilot'}})) }) } } };
test('experiment route requires distinct models and separate execution action; exports preserve full evidence privately', async t => {
  let calls=0;
  const result={state:'complete',stage:'complete',inventory:[],trials:[],transcripts:[{content:'private full transcript'}],registration:{plan:{referenceEdits:['hidden']}},patch:'proposed patch\n',limitations:[],pruneRule:'fixed rule'};
  const server=await startServer({parent:experimentParent,demo:true,experiment:async()=>{calls++; return result;}}); t.after(()=>server.close());
  await fetch(`${server.url}api/models`);
  const input={url:'https://github.com/a/b',model:'actor',judgeModel:'judge',image:'node:24',execute:true};
  const post=value=>fetch(`${server.url}api/experiment`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
  assert.equal((await post({...input,execute:false})).status,400);
  assert.equal((await post({...input,judgeModel:'actor'})).status,400);
  assert.equal(calls,0);
  assert.equal((await post(input)).status,202);
  const state=await poll(server,s=>s.experiment?.state==='complete'); assert.equal(state.report.demo,true); assert.equal(state.experiment.patchAvailable,true); assert.equal(state.experiment.transcripts,undefined); assert.equal(state.experiment.registration.plan,undefined);
  assert.equal((await (await fetch(`${server.url}api/experiment.json`)).json()).transcripts[0].content,'private full transcript');
  assert.equal(await (await fetch(`${server.url}api/experiment.patch`)).text(),'proposed patch\n');
  assert.equal((await fetch(`${server.url}api/experiment.json`,{headers:{Origin:'https://evil.test'}})).status,403);
});
test('cancelling an experiment preserves partial evidence and withholds a patch', async t=>{
  const server=await startServer({parent:experimentParent,experiment:async(parent,input,{signal,update})=>{
    const report={state:'running',inventory:[],trials:[],transcripts:[],patch:null,limitations:[]}; update(report);
    await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true})); return {...report,state:'cancelled'};
  }}); t.after(()=>server.close());
  await fetch(`${server.url}api/models`);
  const post=(path,body)=>fetch(`${server.url}api/${path}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  await post('experiment',{url:'https://github.com/a/b',model:'actor',judgeModel:'judge',image:'node:24',execute:true});
  await poll(server,s=>s.experiment?.state==='running'); await post('cancel',{});
  assert.equal((await poll(server,s=>s.phase==='cancelled')).experiment.state,'cancelled');
  assert.equal((await fetch(`${server.url}api/experiment.patch`)).status,409);
});
