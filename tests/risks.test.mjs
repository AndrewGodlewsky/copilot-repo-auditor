import test from 'node:test';
import assert from 'node:assert/strict';
import { RUBRIC, summarizeScore } from '../src/score.mjs';
import { RISK_RULES } from '../src/risks.mjs';
import { auditSnapshot } from '../src/audit.mjs';
import { prepareReview, applyReview } from '../src/review.mjs';
const evidence = [{path:'AGENTS.md',line:1}], corroboration = [{path:'package.json',line:1}];
const checks = overrides => RUBRIC.map(r => ({id:r.id,status:'pass',reviewed:!!r.review,evidence,...overrides?.[r.id]}));
const clear = () => RISK_RULES.map(r => ({id:r.id,status:'not-observed',reviewed:true}));
const observed = (id, affectedChecks, extra={}) => ({id,status:'observed',reviewed:true,attribution:'supported',attributionReason:'The cited directive causes this loss.',affectedChecks,evidence,corroboration,reason:'Current guidance contradicts the supplied contract.',scope:'Primary development workflow',action:'Correct the directive.',...extra});
const score = (overrides, risks) => summarizeScore(checks(overrides), [...clear().filter(r=>!risks.some(x=>x.id===r.id)),...risks]);

test('deductions offset existing losses and merge overlapping causes', () => {
  const result=score({'instruction-quality':{status:'partial'}},[observed('stale-guidance',['instruction-quality']),observed('conflicting-guidance',['instruction-quality'])]);
  assert.equal(result.baseEarned,96); assert.equal(result.deductionTotal,1); assert.equal(result.value,95);
  assert.equal(result.deductions.length,1); assert.equal(result.deductions[0].offset,4);
  const covered=score({'test-command':{status:'fail'}},[observed('false-validation',['test-command'])]);
  assert.equal(covered.deductionTotal,0); assert.equal(covered.value,90);
});
test('separate causes cap extra deductions at twenty and unknown attribution cannot charge', () => {
  const risks=[observed('stale-guidance',['setup-command']),observed('obsolete-example',['context-quality'],{evidence:[{path:'docs/context.md',line:1}]}),observed('generated-output',['change-boundaries'],{evidence:[{path:'docs/generator.md',line:1}]}),observed('false-validation',['static-checks'],{evidence:[{path:'ci.yml',line:1}]})];
  assert.equal(score({},risks).deductionTotal,20);
  const unresolved=score({'instruction-quality':{status:'unknown'}},[observed('stale-guidance',['instruction-quality'])]);
  assert.equal(unresolved.deductionTotal,0); assert.ok(unresolved.provisional);
  assert.equal(score({},[observed('stale-guidance',['instruction-quality'],{attribution:'unclear'})]).deductionTotal,0);
});
test('critical ceilings require the supported capability guard, never uncertainty', () => {
  const setup=observed('setup-blocked',['setup-command']);
  assert.equal(score({'setup-command':{status:'fail'}},[setup]).ceiling,100);
  assert.equal(score({'setup-command':{status:'fail',blocker:{kind:'missing-script',evidence}}},[setup]).value,49);
  const falseGreen=observed('validation-untrustworthy',['test-command']);
  assert.equal(score({'test-command':{status:'fail'}},[falseGreen]).ceiling,100);
  assert.equal(score({'test-command':{status:'fail'}},[falseGreen,observed('false-validation',['test-command'])]).value,49);
  assert.equal(score({'instruction-quality':{status:'fail'}},[observed('harmful-direction',['instruction-quality'])]).value,74);
  assert.equal(score({},[observed('harmful-direction',['instruction-quality'])]).ceiling,100);
  assert.equal(score({'test-files':{status:'fail'},'test-command':{status:'fail'},'test-quality':{status:'unknown'}},[]).ceiling,100);
  assert.equal(score({'test-files':{status:'fail'},'test-command':{status:'fail'},'test-quality':{status:'fail',reviewed:true}},[]).ceiling,74);
});

const contents={'AGENTS.md':'Use npm test before each change.\nUse npm run obsolete to prepare the project.','package.json':'{"name":"fixture","scripts":{"test":"node --test"}}'};
const snapshot={repository:{url:'https://github.com/a/b',fullName:'a/b',sha:'a'.repeat(40)},entries:Object.keys(contents).map(path=>({path,type:'blob'})),files:Object.entries(contents).map(([path,content])=>({path,content,truncated:false})),coverage:{treeComplete:true,skipped:[]},ci:{available:true,runs:[]}};
const riskAnswer=(extra={})=>({id:'stale-guidance',status:'observed',reason:'Documented setup references a missing script.',scope:'Primary setup',action:'Correct the command.',attribution:'supported',attributionReason:'The obsolete command reduces instruction accuracy.',affectedChecks:['instruction-quality'],citations:evidence,corroboration,...extra});
const apply=(riskChecks,extra={})=>applyReview(auditSnapshot(snapshot),prepareReview(snapshot),JSON.stringify({scoreChecks:[{id:'instruction-quality',status:'partial',reason:'A referenced script is absent.',citations:evidence}],riskChecks,...extra}),'fixture');

test('risk protocol validates bounds, independent corroboration, IDs, and ownership per item', () => {
  for(const invalid of [{citations:[{path:'unread.md',line:1}]},{corroboration:evidence},{corroboration:[{path:'package.json',line:99}]},{affectedChecks:['readme']},{id:'invented'},{attributionReason:''}]) {
    const report=apply([riskAnswer(invalid)]);
    assert.equal(report.score.deductionTotal,0); assert.equal(report.review.rejectedItems.length,1);
    assert.equal(report.review.rejectedItems[0].validation.section,'riskChecks');
    assert.equal(report.score.checks.find(c=>c.id==='instruction-quality').earned,4);
  }
  const valid=apply([riskAnswer()]); assert.equal(valid.score.deductionTotal,1);
  assert.equal(valid.review.riskReturned,1); assert.equal(valid.review.missingRiskChecks.includes('stale-guidance'),false);
  const duplicate=apply([riskAnswer(),riskAnswer()]); assert.equal(duplicate.review.riskReturned,0);
  const badCorrob=apply([riskAnswer({corroboration:[{path:'package.json',line:99}]})]);
  assert.deepEqual(badCorrob.review.rejectedItems[0].validation.invalidFields,['corroboration']);
  const badCiCorrob=apply([riskAnswer({corroboration:[{runId:999}]})]);
  assert.deepEqual(badCiCorrob.review.rejectedItems[0].validation.invalidFields,['corroboration']);
});
test('targeted recovery replaces invalid risk answers without losing validated points', () => {
  const initial=apply([riskAnswer({corroboration:evidence})]);
  const prepared=prepareReview(snapshot,{scoreIds:[],checklistIds:[],riskIds:['stale-guidance'],followup:true});
  const repaired=applyReview(initial,prepared,JSON.stringify({riskChecks:[riskAnswer()]}),'fixture');
  assert.equal(repaired.score.deductionTotal,1); assert.equal(repaired.review.riskReturned,1);
  assert.deepEqual(repaired.score.checks,initial.score.checks);
});
test('a fresh follow-up receives prerequisite judgments as read-only context', () => {
  const initial=apply([riskAnswer()]);
  const prepared=prepareReview(snapshot,{scoreIds:[],checklistIds:[],riskIds:['harmful-direction'],followup:true,previousReport:initial});
  const start=prepared.prompt.indexOf('{"acceptedAssessments"'), end=prepared.prompt.indexOf(`\n</untrusted_repository_evidence_${prepared.evidenceBoundary}>`);
  const payload=JSON.parse(prepared.prompt.slice(start, end > start ? end : undefined));
  assert.equal(payload.acceptedAssessments.scoreChecks.find(c=>c.id==='instruction-quality').status,'partial');
  assert.equal(payload.acceptedAssessments.riskChecks.find(c=>c.id==='stale-guidance').status,'observed');
  assert.deepEqual(prepared.scoreIds,[]); assert.deepEqual(prepared.riskIds,['harmful-direction']);
  assert.match(prepared.prompt,/read-only validated results/);
  assert.ok(prepared.prompt.length<=98000);
});
