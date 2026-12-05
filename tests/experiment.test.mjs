import test from 'node:test';
import assert from 'node:assert/strict';
import { runExperiment, verifyEnforcementInclusion } from '../src/experiment.mjs';
import { validateClaims, selectCondition, blind, agentConversation, regressionPath, validatePlan, normalEnforcement } from '../src/experiment-protocol.mjs';
const file = (path, content) => ({path,content,encoding:'utf8',mode:'100644'});
const files = [file('AGENTS.md','Follow the domain rules. Keep changes focused. Check boundary cases.'),file('README.md','A real small package with examples.'),file('app.mjs','export const answer = 0;\n')];
const plan = {enforcementEdits:[],enforcements:[],domainEdits:[{path:'AGENTS.md',content:'Keep domain boundaries.'},{path:'README.md',content:null}],minimalRoot:'Be precise.',validationCommands:['validate'],tasks:[{description:'Return the correct answer.',rubric:'Correct answer plus boundary behavior.',referenceEdits:[{path:'app.mjs',content:'export const answer = 42;\n'}],probes:[{name:'behavior',stress:false,files:[{path:'hidden-check.mjs',content:'probe'}],entrypoint:'hidden-check.mjs'},{name:'stress',stress:true,files:[{path:'hidden-stress.mjs',content:'probe'}],entrypoint:'hidden-stress.mjs'}],artifacts:[]}]};
function fixture({badControls=false, badJudge=false, cancellation=false}={}) {
  const calls = [], controller = new AbortController(); let registeredBeforeTrials = false, trialCount = 0;
  const options = { signal:controller.signal, load:async()=>({snapshot:{repository:{fullName:'owner/repo',sha:'a'.repeat(40),private:false}},files}), update:report=>{if(report.registrationHash) registeredBeforeTrials=true;},
    sandboxFactory:async()=>({image:`sha256:${'a'.repeat(64)}`,execute:async(fs,commands,artifacts,{probeEntry}={})=>{
      assert.ok(fs.every(f=>!f.path.endsWith('.md')));
      const solved = fs.find(f=>f.path==='app.mjs')?.content.includes('42');
      return {results:[...commands.map(()=>({exitCode:0,stdout:'',stderr:''})),...(probeEntry?[{exitCode:(!solved || badControls)?1:0,stdout:'',stderr:''}]:[])],artifacts:[]};
    }}),
    connect:async(parent,model,prompt,config)=>{
      calls.push({model,prompt,system:config.systemMessage});
      if (!config.conversation) { assert.equal(model,'judge'); assert.doesNotMatch(prompt,/conditionCommits|transcript|registeredAt|refs\/heads|aaaaaaaa/); return JSON.stringify({score:badJudge?100:8,reason:'Diff implements the behavior.'}); }
      let step = 0, phase;
      return config.conversation({sendAndWait:async({prompt})=>{
        if (!step) {
          calls.push({firstPrompt:prompt});
          phase=prompt.includes('CURRENT PHASE: inventory')?'inventory':prompt.includes('CURRENT PHASE: prepare')?'planning':prompt.startsWith('Implement this task')?'trial':'regressions';
          if (phase==='trial') {assert.ok(registeredBeforeTrials); trialCount++; if(cancellation){controller.abort(); throw new Error('cancelled');}}
        }
        step++;
        const result=phase==='inventory'?{action:'finish',result:{claims:[{start:1,end:1,kind:'judgment',claim:'Domain judgment.'}]}}:phase==='planning'?{action:'finish',result:structuredClone(plan)}:step===1?{action:'read',path:'AGENTS.md'}:step===2?{action:'edit',path:'app.mjs',content:'export const answer = 42;\n'}:{action:'finish',result:{done:true}};
        return {data:{content:JSON.stringify(result)}};
      }});
    }};
  return {options,calls,get trials(){return trialCount;}};
}
test('full experiment forwards the owner prompt, preregisters, runs nine fresh trials, blinds a different judge, and exports only the selected base patch', async()=>{
  const f=fixture(); const report=await runExperiment({}, {url:'https://github.com/owner/repo',model:'actor',judgeModel:'judge',image:'node:24'}, f.options);
  assert.equal(report.state,'complete',report.error); assert.equal(f.trials,9); assert.equal(report.trials.length,9); assert.equal(report.decision.selected,'C');
  assert.equal(f.calls.filter(c=>c.model==='judge').length,9);
  assert.ok(f.calls.some(c=>c.firstPrompt?.includes('Audit all unstructured agent-facing text in this repo')));
  assert.equal(new Set(report.trials.map(t=>t.transcriptId)).size,9);
  assert.match(report.patch,/-Follow the domain rules/); assert.doesNotMatch(report.patch,/answer = 42/);
  assert.ok(report.exposure.find(e=>e.path==='AGENTS.md').injectedIn.length===9);
  assert.equal(report.exposure.find(e=>e.path==='README.md').openedIn.length,0);
});
test('invalid probe controls, judge scores, and cancellation cannot produce a pruning patch',async()=>{
  for(const opts of [{badControls:true},{badJudge:true},{cancellation:true}]) {
    const f=fixture(opts), report=await runExperiment({}, {url:'https://github.com/owner/repo',model:'actor',judgeModel:'judge',image:'node:24'},f.options);
    assert.notEqual(report.state,'complete'); assert.equal(report.patch,null); assert.equal(report.decision.selected,null);
  }
});
test('claim coverage, blinded metadata, and exact replicate sets are enforced',()=>{
  assert.throws(()=>validateClaims({claims:[{start:1,end:1,kind:'judgment',claim:'one'}]},file('AGENTS.md','one\ntwo'),files),/unclassified/);
  assert.throws(()=>validateClaims({claims:[{start:1,end:1,kind:'restates-code',claim:'one',codePaths:['app.mjs']}]},files[0],files),/actually read/);
  const evidence = blind('index abcdef123..123456abc 100644\n+if (conditional) return 1000000;\n+main();\n');
  assert.doesNotMatch(evidence,/abcdef123/); assert.match(evidence,/if \(conditional\) return 1000000/); assert.match(evidence,/main\(\)/);
  const conditions={A:[file('AGENTS.md','longer')],B:[file('AGENTS.md','medium')],C:[file('AGENTS.md','x')]};
  const trials=['A','B','C'].flatMap(condition=>[1,2,3].map(replicate=>({condition,replicate,taskId:'t',valid:true,score:condition==='A'?8:6})));
  assert.equal(selectCondition(trials,conditions,1).selected,'A');
  trials[0].replicate=2; assert.equal(selectCondition(trials,conditions,1).selected,null);
});
test('regressions exclude production names and enforcement stays in normal validation',()=>{
  for(const path of ['src/latest.mjs','src/testimony.mjs','contest/app.js']) assert.equal(regressionPath(path),false);
  assert.equal(regressionPath('src/app.test.mjs'),true); assert.equal(regressionPath('tests/app.mjs'),true);
  const invalid=structuredClone(plan); invalid.enforcementEdits=[{path:'checks.mjs',content:'check'}]; invalid.enforcements=[{claimId:'rule',paths:['checks.mjs'],command:'unused command'}];
  assert.throws(()=>validatePlan(invalid,files,[{claims:[{kind:'enforceable',id:'rule'}]}]),/normal validation/);
  invalid.validationCommands=['unused command']; assert.throws(()=>validatePlan(invalid,files,[{claims:[{kind:'enforceable',id:'rule'}]}]),/not wired/);
  assert.equal(normalEnforcement('node checks/rule.mjs',['checks/rule.mjs'],files),false);
  assert.equal(normalEnforcement('npm run check',['checks/rule.mjs'],[...files,file('package.json',JSON.stringify({scripts:{check:'node checks/rule.mjs'}}))]),true);
  assert.equal(normalEnforcement('npm test',['tests/rule.test.mjs'],[...files,file('package.json',JSON.stringify({scripts:{test:'node --test tests/smoke.test.mjs'}}))]),false);
  assert.equal(normalEnforcement('npm test',['tests/rule.test.mjs'],[...files,file('package.json',JSON.stringify({scripts:{test:'node --test tests/*.test.mjs'}}))]),true);
  assert.equal(normalEnforcement('npm run check',['src/ignored.ts'],[...files,file('package.json',JSON.stringify({scripts:{check:'tsc --noEmit'}}))]),false);
});
test('actors cannot edit guidance or execute arbitrary commands',async()=>{
  for(const action of [{action:'edit',path:'AGENTS.md',content:'new'},{action:'run',index:20}]) await assert.rejects(agentConversation({sendAndWait:async()=>({data:{content:JSON.stringify(action)}})},{prompt:'task',files,transcript:{},editable:true}));
});
test('normal checks must fail when each claimed enforcement file is corrupted',async()=>{
  const enforcements=[{paths:['checks/rule.rs'],command:'cargo check'}];
  const fake=exitCode=>({execute:async()=>({results:[{exitCode,stdout:'',stderr:''}],artifacts:[]})});
  await assert.rejects(verifyEnforcementInclusion(files,enforcements,fake(0)),/not demonstrably included/);
  await verifyEnforcementInclusion(files,enforcements,fake(1));
});
