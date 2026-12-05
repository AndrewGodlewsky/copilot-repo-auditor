import assert from 'node:assert/strict';
import { createSandbox } from '../src/experiment-sandbox.mjs';
import { runExperiment, verifyEnforcementInclusion } from '../src/experiment.mjs';

// Real Git/Docker execution with deterministic model responses; this is not a live Copilot evaluation.
const image = process.env.EXPERIMENT_IMAGE || 'node:24-bookworm-slim';
const file = (path, content) => ({ path, content, encoding: 'utf8', mode: '100644' });
const sandbox = await createSandbox(image);
const probes = [{ path: 'check.mjs', content: "import assert from 'node:assert/strict'; import { answer } from '/work/repo/app.mjs'; assert.equal(answer,42);" }];
const check = files => sandbox.execute(files, ['true'], [], { probes, probeEntry: 'check.mjs' });
assert.equal((await check([file('app.mjs','export const answer = 0;')])).results.at(-1).exitCode, 1);
assert.equal((await check([file('app.mjs','export const answer = 42;')])).results.at(-1).exitCode, 0);
const earlyExit = await check([file('app.mjs','export const answer = 0; process.exit(0);')]);
assert.equal(earlyExit.results.at(-1).exitCode,-1); assert.equal(earlyExit.results.at(-1).completed,false);
const spoof = await check([file('app.mjs',"export const answer=0; const marker=process.execArgv.join(' ').match(/AUDITOR_COMPLETED_[a-f0-9]{48}/)?.[0]; console.log(marker); process.exit(0);")]);
assert.equal(spoof.results.at(-1).completed,false);
const tamper = await sandbox.execute([file('app.mjs','export const answer = 0;')], ['echo "console.log(42)" > /probes/check.mjs'], [], { probes, probeEntry:'check.mjs' });
assert.notEqual(tamper.results[0].exitCode,0); assert.notEqual(tamper.results[1].exitCode,0);
const checks=[file('tests/smoke.test.mjs',"import test from 'node:test'; test('smoke',()=>{});"),file('tests/rule.test.mjs',"import test from 'node:test'; test('rule',()=>{});")];
await assert.rejects(verifyEnforcementInclusion(checks,[{paths:['tests/rule.test.mjs'],command:'node --test tests/smoke.test.mjs'}],sandbox),/not demonstrably included/);
await verifyEnforcementInclusion(checks,[{paths:['tests/rule.test.mjs'],command:'node --test tests/*.test.mjs'}],sandbox);

const files = [file('AGENTS.md','Keep changes focused. Preserve public behavior. Test boundary cases.'),file('app.mjs','export const answer = 0;')];
const plan = { enforcementEdits:[], enforcements:[], domainEdits:[{path:'AGENTS.md',content:'Preserve public behavior.'}], minimalRoot:'Be precise.', validationCommands:['node --check app.mjs'], tasks:[{
  description:'Change the answer export to 42.', rubric:'The answer export must equal 42 and remain stable across repeated imports.', referenceEdits:[{path:'app.mjs',content:'export const answer = 42;'}],
  probes:[{name:'correct answer',stress:false,files:probes,entrypoint:'check.mjs'}, {name:'repeated imports',stress:true,files:[{path:'stress.mjs',content:"import assert from 'node:assert/strict'; for(let i=0;i<1000;i++) assert.equal((await import('/work/repo/app.mjs')).answer,42);"}],entrypoint:'stress.mjs'}],artifacts:[],
}] };
let actors = 0, judges = 0;
const report = await runExperiment({}, { url:'https://github.com/example/smoke-fixture', model:'fixture-actor', judgeModel:'fixture-judge', image }, {
  load:async()=>({snapshot:{repository:{fullName:'example/smoke-fixture',sha:'a'.repeat(40),private:false}},files}),
  progress:message=>console.log(message),
  connect:async(parent,model,prompt,options)=>{
    if(!options.conversation) { judges++; return JSON.stringify({score:8,reason:'The diff meets the fixture rubric.'}); }
    let index=0, phase;
    return options.conversation({sendAndWait:async({prompt})=>{
      if(!index) phase=prompt.includes('CURRENT PHASE: inventory')?'inventory':prompt.includes('CURRENT PHASE: prepare')?'plan':'trial';
      index++;
      if(phase==='trial' && index===1) actors++;
      const action=phase==='inventory'?{action:'finish',result:{claims:[{start:1,end:1,kind:'judgment',claim:'Preserve behavior and focus the change.'}]}}:phase==='plan'?{action:'finish',result:plan}:index===1?{action:'edit',path:'app.mjs',content:'export const answer = 42;'}:{action:'finish',result:{done:true}};
      return {data:{content:JSON.stringify(action)}};
    }});
  },
});
assert.equal(report.state,'complete',report.error); assert.equal(actors,9); assert.equal(judges,9); assert.equal(report.decision.selected,'C');
assert.doesNotMatch(report.patch,/answer = 42/);
console.log('Real Docker/Git smoke passed: negative and positive probes, early-exit rejection, denied probe writes, nine trials, separate fixture judging, and a text-only proposed patch. Copilot responses were simulated.');
