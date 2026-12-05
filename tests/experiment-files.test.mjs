import test from 'node:test';
import assert from 'node:assert/strict';
import { safePath, editFiles, codeFingerprint, createCommitStore, loadExperimentRepository } from '../src/experiment-files.mjs';
import { createHash } from 'node:crypto';
const files = [{path:'AGENTS.md',content:'Run tests.',encoding:'utf8',mode:'100644'}, {path:'src/main.js',content:'export const x = 1;\n',encoding:'utf8',mode:'100644'}];
test('experiment files reject traversal, Git internals, Windows collisions, and binary edits', () => {
  for (const path of ['../x','/tmp/x','a\\b','a/.git/config','C:x','a/NUL.txt','x.','.repo-auditor-probe.js']) assert.throws(() => safePath(path));
  assert.throws(() => editFiles(files, [{path:'src/main.js',content:'x'}], {textOnly:true}));
  assert.throws(() => editFiles(files, [{path:'agents.md',content:'x'}]));
  assert.throws(() => editFiles(files, [{path:'AGENTS.md',content:'x'}], {codeOnly:true}));
  assert.equal(codeFingerprint(files),codeFingerprint(editFiles(files,[{path:'AGENTS.md',content:'Shorter.'}])));
});
test('condition commits produce an applicable proposed diff without altering the original files', async () => {
  const store = await createCommitStore();
  try {
    const first = await store.commit(files), second = await store.commit(editFiles(files,[{path:'AGENTS.md',content:'Short.'}]));
    assert.match(first,/^[a-f0-9]{40}$/); assert.notEqual(first,second);
    const diff = await store.diff(first,second); assert.match(diff,/-Run tests\./); assert.match(diff,/\+Short\./); assert.doesNotMatch(diff,/src\/main/);
    assert.equal(files[0].content,'Run tests.');
  } finally { await store.close(); }
});
test('tracked files remain in snapshots even if ignored, and patch trailing context is preserved', async () => {
  const store = await createCommitStore();
  try {
    const original = [...files, {path:'.gitignore',content:'generated.js\n',encoding:'utf8',mode:'100644'}, {path:'generated.js',content:'original\n\n',encoding:'utf8',mode:'100644'}];
    const a = await store.commit(original), b = await store.commit(editFiles(original,[{path:'generated.js',content:'changed\n\n'}]));
    const patch = await store.diff(a,b); assert.match(patch,/generated.js/); assert.ok(patch.endsWith(' \n'));
  } finally {await store.close();}
});
test('experiment collection reads complete pinned blobs including unsampled skills and rejects content mismatches', async () => {
  const content='Keep domain knowledge concise.', bytes=Buffer.from(content), sha=createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'), commit='a'.repeat(40);
  const entry={path:'.github/skills/task/SKILL.md',mode:'100644',type:'blob',size:bytes.length,sha}; let corrupt=false;
  const request=async path=>{
    if(path==='/repos/a/b') return {full_name:'a/b',default_branch:'main'};
    if(path.includes('/commits/')) return {sha:commit};
    if(path.includes('/git/trees/')) {assert.match(path,new RegExp(commit));return {tree:[entry],truncated:false};}
    if(path.includes('/actions/')) return {workflow_runs:[],total_count:0};
    if(path.includes('/git/blobs/')) {assert.ok(path.endsWith(sha)); return {encoding:'base64',content:Buffer.from(corrupt?'other':content).toString('base64')};}
    throw new Error(`Unexpected API route ${path}`);
  };
  const result=await loadExperimentRepository('https://github.com/a/b',{request}); assert.equal(result.files[0].content,content); assert.equal(result.snapshot.files.length,0);
  corrupt=true; await assert.rejects(loadExperimentRepository('https://github.com/a/b',{request}),/pinned Git blob/);
});
