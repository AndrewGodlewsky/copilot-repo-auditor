import test from 'node:test';
import assert from 'node:assert/strict';
import { safePath, editFiles, codeFingerprint, createCommitStore } from '../src/experiment-files.mjs';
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
