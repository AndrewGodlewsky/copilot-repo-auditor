import test from 'node:test';
import assert from 'node:assert/strict';
import { containerArgs, createSandbox } from '../src/experiment-sandbox.mjs';
const id = `sha256:${'a'.repeat(64)}`;
test('sandbox pins image, disables network and privilege, and has no host mounts', () => {
  const args = containerArgs(id,'copilot-context-abc');
  for (const flag of ['--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--pull=never']) assert.ok(args.includes(flag));
  assert.match(args.at(-1), /uid:65534,gid:65534/);
  assert.ok(!args.some(a => a === '-v' || a.startsWith('--mount') || a.includes('docker.sock')));
});
test('sandbox stops a container when execution fails or is cancelled', async () => {
  const calls = []; let fail = false;
  const sandbox = await createSandbox('node:24',{run:async args => {
    if(args[0] !== 'context') { assert.equal(args[0],'--host'); assert.equal(args[1],'unix:///var/run/docker.sock'); args=args.slice(2); }
    calls.push(args);
    if (args[0] === 'context') return JSON.stringify('unix:///var/run/docker.sock');
    if (args[0] === 'image') return JSON.stringify([{Id:id,Os:'linux',Config:{}}]);
    if (args[0] === 'run') { if (fail) throw new Error('cancelled'); return JSON.stringify({results:[{exitCode:0,stdout:'',stderr:''}],artifacts:[]}); }
    return '';
  }});
  fail = true; await assert.rejects(sandbox.execute([],['test command']),/cancelled/);
  assert.equal(calls.filter(a => a[0] === 'rm').length,2);
});
test('sandbox rejects a remote Docker context before sending repository data', async () => {
  await assert.rejects(createSandbox('node:24',{run:async args=>{
    assert.equal(args[0],'context'); return JSON.stringify('ssh://remote.example');
  }}),/local Docker/);
});
