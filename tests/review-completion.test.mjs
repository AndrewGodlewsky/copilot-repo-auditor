import test from 'node:test';
import assert from 'node:assert/strict';
import { auditSnapshot } from '../src/audit.mjs';
import { prepareReview, applyReview } from '../src/review.mjs';
import { READINESS_CHECKLIST } from '../src/readiness.mjs';
import { startServer } from './helpers/server.mjs';
import { markdownReport } from '../src/export.mjs';
import { htmlReport } from '../src/html-report.mjs';
import * as assessment from '../src/assessment.mjs';
const snapshot = { repository: { fullName: 'a/b', url: 'https://github.com/a/b', sha: 'a'.repeat(40) }, entries: [{ path: 'AGENTS.md', type: 'blob' }], files: [{ path: 'AGENTS.md', content: 'Run npm test.', truncated: false }], coverage: { treeComplete: true, skipped: [] }, ci: { available: false, runs: [] } };
const baseResponse = { summary: 'Review of the supplied instructions.', findings: [] };
const riskAnswers = (ids = prepareReview(snapshot).riskIds) => ids.map(id => ({ id, status: 'unknown', reason: 'This instruction excerpt does not establish whether the risk is present.', scope: '', action: 'Collect the relevant configuration and active guidance.', attribution: 'unclear', attributionReason: '', affectedChecks: [], citations: [], corroboration: [] }));
const response = { ...baseResponse, riskChecks: riskAnswers() };
const scoreAnswer = { id: 'instruction-quality', status: 'partial', reason: 'A command is supplied but its manifest is not included.', citations: [{ path: 'AGENTS.md', line: 1 }] };
const unknownScoresFor = (source = snapshot) => prepareReview(source).scoreIds.map(id => ({ id, status: 'unknown', reason: 'The single instruction excerpt does not include the source or configuration needed for this criterion.', citations: [] }));
const unknownScores = unknownScoresFor();
const allChecklistIds = READINESS_CHECKLIST.map(c => c.id);
const unknownChecklist = READINESS_CHECKLIST.map(c => ({ id: c.id, status: 'unknown', reason: 'The required source, configuration, or execution evidence is not in the supplied excerpt.', action: 'Collect the relevant evidence before deciding.', citations: [] }));
const assessableChecklist = READINESS_CHECKLIST.filter(c => !c.requiresExternalEvidence).map(c => ({ id: c.id, status: 'unknown', reason: 'The required source, configuration, or execution evidence is not in the supplied excerpt.', action: 'Collect the relevant evidence before deciding.', citations: [] }));
const finding = { category: 'instructions', status: 'Needs attention', title: 'Explain the test prerequisites', detail: 'The command lacks its required environment.', action: 'Document the prerequisites.', citations: [{ path: 'AGENTS.md', line: 1 }] };

test('default AI review completes with only scoreChecks and riskChecks without requesting 62 checklist items', () => {
  const prepared = prepareReview(snapshot);
  assert.deepEqual(prepared.checklistIds, []);
  const report = applyReview(auditSnapshot(snapshot), prepared, JSON.stringify({ ...response, scoreChecks: unknownScores }), 'fixture');
  assert.equal(report.review.state, 'complete');
  assert.equal(report.review.scoreReturned, unknownScores.length);
  assert.equal(report.review.checklistTotal, 0);
  assert.equal(report.review.checklistReturned, 0);
  assert.equal(report.review.riskReturned, 9);
  assert.doesNotMatch(markdownReport(report), /analysis criteria/);
  assert.doesNotMatch(htmlReport(report), /analysis criteria/);
});

test('repaired checklist answers are reported as recovered while exclusion history is retained', () => {
  const initial = applyReview(auditSnapshot(snapshot), prepareReview(snapshot, { checklistIds: allChecklistIds }), JSON.stringify({ ...response, scoreChecks: unknownScores, readinessChecks: unknownChecklist.map((c, i) => i < 4 ? { ...c, status: 'strong', citations: [] } : c) }), 'fixture');
  const prepared = prepareReview(snapshot, { scoreIds: [], checklistIds: initial.review.missingChecklistChecks, riskIds: initial.review.missingRiskChecks, followup: true });
  const repaired = applyReview(initial, prepared, JSON.stringify({ ...response, riskChecks: [], scoreChecks: [], readinessChecks: unknownChecklist.slice(0, 4) }), 'fixture');
  assert.equal(repaired.review.state, 'complete');
  assert.equal(repaired.review.rejectedItems.length, 4);
  assert.match(htmlReport(repaired), /AI answers recovered/);
  assert.match(markdownReport(repaired), /AI answers recovered/);
  assert.equal(assessment.reviewIssueSummary(initial).unresolvedCount, 4);
  assert.equal(assessment.reviewIssueSummary(repaired).recoveredCount, 4);
  assert.equal(assessment.reviewIssueSummary(repaired).unresolvedCount, 0);
  assert.match(assessment.reviewIssueSummary(repaired).title, /recovered/i);
  const excludedFinding = applyReview(auditSnapshot(snapshot), prepareReview(snapshot, { checklistIds: allChecklistIds }), JSON.stringify({ ...response, findings: [{ ...finding, citations: [] }], scoreChecks: unknownScores, readinessChecks: unknownChecklist }), 'fixture');
  assert.equal(assessment.reviewIssueSummary(excludedFinding).unresolvedCount, 1, 'A completed checklist does not recover an excluded finding');
  const partial = applyReview(auditSnapshot(snapshot), prepareReview(snapshot, { checklistIds: allChecklistIds }), JSON.stringify({ ...response, scoreChecks: unknownScores, readinessChecks: unknownChecklist.slice(1) }), 'fixture');
  const repairedWithExtra = applyReview(partial, prepareReview(snapshot, { scoreIds: [], checklistIds: [unknownChecklist[0].id], riskIds: partial.review.missingRiskChecks, followup: true }), JSON.stringify({ ...response, riskChecks: [], readinessChecks: [unknownChecklist[0], { ...unknownChecklist[1], status: 'strong', citations: [] }] }), 'fixture');
  assert.equal(repairedWithExtra.review.state, 'complete');
  assert.equal(assessment.reviewIssueSummary(repairedWithExtra).recoveredCount, 0, 'An older accepted answer cannot recover a new invalid follow-up item');
  assert.equal(assessment.reviewIssueSummary(repairedWithExtra).unresolvedCount, 1);
});

test('an unresolved custom lint command receives a grounded AI fallback with its instruction context', () => {
  const content = '# Project instructions\n' + 'Project context.\n'.repeat(350) + '\nRun `python -m project_checks verify --suite`: it runs the lint, format checks, and tests.\n';
  const custom = { ...snapshot, files: [{ path: 'AGENTS.md', content, truncated: true }, ...Array.from({ length: 30 }, (_, i) => ({ path: `tests/test_${i}.py`, content: 'test context\n'.repeat(400), truncated: false }))] };
  custom.entries = custom.files.map(f => ({ path: f.path, type: 'blob' }));
  const report = auditSnapshot(custom), prepared = prepareReview(custom);
  assert.ok(prepared.scoreIds.includes('static-checks'));
  assert.ok(prepared.prompt.length <= 98000);
  const instructions = prepared.files.find(f => f.path === 'AGENTS.md');
  assert.match(instructions.content, /python -m project_checks/);
  const line = instructions.content.split('\n').findIndex(line => line.includes('project_checks')) + 1;
  const answer = { id: 'static-checks', status: 'pass', reason: 'The documented project command explicitly includes lint checks; it was not executed.', citations: [{ path: 'AGENTS.md', line }] };
  const result = applyReview(report, prepared, JSON.stringify({ ...response, scoreChecks: [answer] }), 'fixture');
  const check = result.score.checks.find(c => c.id === answer.id);
  assert.equal(check.earned, 5); assert.equal(check.reviewed, true); assert.equal(check.source, 'Copilot assessment');
  assert.equal(result.review.scoreTotal, prepared.scoreIds.length); assert.equal(result.review.scoreReturned, 1);
  assert.equal(result.review.missingScoreChecks.includes('static-checks'), false);
  const invalid = applyReview(report, prepared, JSON.stringify({ ...response, scoreChecks: [{ ...answer, citations: [] }] }), 'fixture');
  assert.equal(invalid.score.checks.find(c => c.id === answer.id).earned, 0);
  assert.ok(invalid.review.missingScoreChecks.includes('static-checks'));
  const known = structuredClone(custom); known.files[0] = { path: 'AGENTS.md', content: 'Run ruff check .', truncated: false };
  known.files.push({ path: 'pyproject.toml', content: '[project]\nname = "app"\ndependencies = ["ruff==0.9.0"]\n', truncated: false });
  known.entries = known.files.map(f => ({ path: f.path, type: 'blob' }));
  assert.equal(prepareReview(known).scoreIds.includes('static-checks'), false, 'AI must not overwrite a resolved file check');
});

test('a malformed findings section cannot discard all valid scoring, risk, and checklist answers', () => {
  for (const findings of [undefined, null, {}, 'No findings', Array.from({ length: 13 }, (_, i) => ({ ...finding, title: `Finding ${i + 1}` }))]) {
    const initial = auditSnapshot(snapshot);
    const report = applyReview(initial, prepareReview(snapshot, { checklistIds: allChecklistIds }), JSON.stringify({ ...response, findings, scoreChecks: [scoreAnswer, ...unknownScores.filter(c => c.id !== scoreAnswer.id)], readinessChecks: unknownChecklist }), 'fixture');
    assert.equal(report.review.state, 'complete');
    assert.equal(report.review.scoreReturned, unknownScores.length); assert.equal(report.review.checklistReturned, 62);
    assert.equal(report.score.checks.find(c => c.id === scoreAnswer.id).earned, 4);
    assert.ok(report.findings.length <= initial.findings.length + 12);
  }
});

test('optional summary problems and overlong findings disclose precise section diagnostics in reports', () => {
  for (const summary of [null, {}, '', 'x'.repeat(1601)]) {
    const report = applyReview(auditSnapshot(snapshot), prepareReview(snapshot, { checklistIds: allChecklistIds }), JSON.stringify({ riskChecks: riskAnswers(), summary, findings: Array(13).fill(finding), scoreChecks: unknownScores, readinessChecks: unknownChecklist }), 'fixture');
    assert.equal(report.review.state, 'complete');
    assert.equal(typeof report.review.summary, 'string');
    assert.deepEqual(report.review.rejectedItems[1].validation, { section: 'findings', actualType: 'array', reason: 'too-many', actualCount: 13, limit: 12 });
    for (const exported of [markdownReport(report), htmlReport(report)]) {
      assert.match(exported, /findings section/); assert.doesNotMatch(exported, /NaN|undefined/);
    }
  }
});

test('malformed required sections preserve other sections and stay missing for a follow-up', () => {
  for (const value of [null, {}, 'private model content', 42]) {
    const initial = auditSnapshot(snapshot), prepared = prepareReview(snapshot, { checklistIds: allChecklistIds });
    const scoreBad = applyReview(initial, prepared, JSON.stringify({ ...response, findings: [finding], scoreChecks: value, readinessChecks: unknownChecklist }), 'fixture');
    assert.equal(scoreBad.review.state, 'incomplete'); assert.equal(scoreBad.review.scoreReturned, 0); assert.equal(scoreBad.review.checklistReturned, 62);
    assert.equal(scoreBad.findings.length, initial.findings.length + 1);
    const checklistBad = applyReview(initial, prepared, JSON.stringify({ ...response, scoreChecks: unknownScores, readinessChecks: value }), 'fixture');
    assert.equal(checklistBad.review.state, 'incomplete'); assert.equal(checklistBad.review.scoreReturned, unknownScores.length); assert.equal(checklistBad.review.checklistReturned, 0);
    assert.equal(JSON.stringify(checklistBad.review.rejectedItems).includes('private model content'), false);
  }
});

test('extra and duplicate array entries do not poison valid neighbors or earn extra points', () => {
  const report = applyReview(auditSnapshot(snapshot), prepareReview(snapshot, { checklistIds: allChecklistIds }), JSON.stringify({ ...response, scoreChecks: [scoreAnswer, ...unknownScores.filter(c => c.id !== scoreAnswer.id), { ...scoreAnswer, id: 'invented' }], readinessChecks: [...unknownChecklist, unknownChecklist[0]] }), 'fixture');
  assert.equal(report.review.scoreReturned, unknownScores.length); assert.equal(report.review.checklistReturned, 61);
  assert.deepEqual(report.review.missingChecklistChecks, [unknownChecklist[0].id]);
  assert.equal(report.score.checks.find(c => c.id === scoreAnswer.id).earned, 4);
  assert.equal(report.review.rejectedItems.length, 3);
});

test('pathological arrays are bounded and duplicates beyond the validation limit still invalidate an ID', () => {
  const report = applyReview(auditSnapshot(snapshot), prepareReview(snapshot, { checklistIds: allChecklistIds }), JSON.stringify({ ...response, scoreChecks: [scoreAnswer, ...Array(150).fill(null), scoreAnswer], readinessChecks: unknownChecklist }), 'fixture');
  assert.equal(report.review.scoreReturned, 0); assert.equal(report.review.checklistReturned, 62);
  assert.equal(report.review.rejectedItems.length, 129);
  assert.deepEqual(report.review.rejectedItems[0].validation, { section: 'scoreChecks', actualType: 'array', reason: 'too-many', actualCount: 152, limit: 128 });
  assert.ok(report.review.rejectedItems[1].validation.invalidFields.includes('duplicate'));
});

test('a bad citation list on the twelfth finding cannot discard valid scoring, checklist answers, or earlier findings', () => {
  for (const citations of [undefined, [], 'AGENTS.md', Array(6).fill({ path: 'AGENTS.md', line: 1 })]) {
    const findings = Array.from({ length: 12 }, (_, index) => ({ ...finding, title: `Finding ${index + 1}`, ...(index === 11 ? { citations } : {}) }));
    const initial = auditSnapshot(snapshot);
    const report = applyReview(initial, prepareReview(snapshot, { checklistIds: allChecklistIds }), JSON.stringify({ ...response, findings, scoreChecks: unknownScores, readinessChecks: unknownChecklist }), 'fixture');
    assert.equal(report.review.state, 'complete');
    assert.equal(report.review.scoreReturned, unknownScores.length); assert.equal(report.review.checklistReturned, 62);
    assert.equal(report.findings.length, initial.findings.length + 11);
    assert.equal(report.review.rejectedItems.length, 1);
    assert.equal(report.review.rejectedItems[0].validation.section, 'findings');
    assert.equal(report.review.rejectedItems[0].validation.index, 11);
    assert.deepEqual(report.review.rejectedItems[0].validation.invalidFields, ['citations']);
    assert.match(markdownReport(report), /Excluded AI output/);
  }
});

test('malformed finding fields remain item rejections without losing neighboring valid answers', () => {
  const initial = auditSnapshot(snapshot);
  for (const bad of [null, { ...finding, category: { toString: null } }, { ...finding, citations: [null] }, { ...finding, citations: [{ path: { toString: null }, line: 1 }] }]) {
    const report = applyReview(initial, prepareReview(snapshot, { checklistIds: allChecklistIds }), JSON.stringify({ ...response, findings: [finding, bad], scoreChecks: [scoreAnswer] }), 'fixture');
    assert.equal(report.review.rejectedItems.length, 1); assert.equal(report.review.rejectedItems[0].validation.index, 1);
    assert.equal(report.findings.length, initial.findings.length + 1);
    assert.equal(report.score.checks.find(c => c.id === scoreAnswer.id).earned, 4);
  }
});

test('an omitted scoring array cannot produce a completed AI review', () => {
  const report = applyReview(auditSnapshot(snapshot), prepareReview(snapshot, { checklistIds: allChecklistIds }), JSON.stringify(baseResponse), 'fixture');
  assert.equal(report.review.state, 'incomplete');
  assert.equal(report.review.scoreReturned, 0); assert.equal(report.review.scoreTotal, unknownScores.length);
  assert.equal(report.review.missingScoreChecks.length, unknownScores.length); assert.equal(report.review.missingChecklistChecks.length, 62);
  assert.equal(report.review.riskReturned, 0); assert.equal(report.review.missingRiskChecks.length, response.riskChecks.length);
  assert.equal(report.score.checks.find(c => c.id === 'instruction-quality').reviewed, false);
  assert.match(report.score.checks.find(c => c.id === 'instruction-quality').reason, /did not return/);
  const exported = markdownReport(report); assert.match(exported, /State: incomplete/); assert.match(exported, /Assessment missing/); assert.ok(exported.includes(`Responses: 0/${unknownScores.length} scoring checks; 0/${unknownChecklist.length} analysis criteria`));
});

test('explicit insufficient evidence counts as an answer without awarding points', () => {
  const report = applyReview(auditSnapshot(snapshot), prepareReview(snapshot, { checklistIds: allChecklistIds }), JSON.stringify({ ...response, scoreChecks: unknownScores, readinessChecks: unknownChecklist }), 'fixture');
  assert.equal(report.review.state, 'complete'); assert.equal(report.review.scoreReturned, unknownScores.length); assert.equal(report.review.checklistReturned, 62);
  assert.equal(report.score.provisional, true); assert.equal(report.score.checks.find(c => c.id === 'instruction-quality').reviewed, true);
  assert.equal(report.score.checks.find(c => c.id === 'instruction-quality').earned, 0);
  assert.equal(report.review.riskReturned, response.riskChecks.length); assert.equal(report.review.riskTotal, 9);
  assert.equal(report.score.riskUnknownCount, 9); assert.equal(report.score.deductionTotal, 0);
  assert.match(markdownReport(report), /Insufficient evidence/);
});

test('follow-up requests only missing IDs and preserves validated findings and assessments', () => {
  const initial = applyReview(auditSnapshot(snapshot), prepareReview(snapshot, { checklistIds: allChecklistIds }), JSON.stringify({ ...response, riskChecks: [response.riskChecks[0]], scoreChecks: [scoreAnswer], readinessChecks: [unknownChecklist[0]] }), 'fixture');
  const prepared = prepareReview(snapshot, { scoreIds: initial.review.missingScoreChecks, checklistIds: initial.review.missingChecklistChecks, riskIds: initial.review.missingRiskChecks, followup: true });
  assert.equal(prepared.scoreIds.includes(scoreAnswer.id), false); assert.equal(prepared.checklistIds.includes(unknownChecklist[0].id), false);
  assert.equal(prepared.riskIds.includes(response.riskChecks[0].id), false); assert.equal(prepared.riskIds.length, 8);
  const final = applyReview(initial, prepared, JSON.stringify({ ...response, riskChecks: riskAnswers(prepared.riskIds), scoreChecks: unknownScores.filter(c => c.id !== scoreAnswer.id), readinessChecks: unknownChecklist.slice(1) }), 'fixture');
  assert.equal(final.review.state, 'complete'); assert.deepEqual(final.findings, initial.findings);
  assert.deepEqual(final.score.checks.find(c => c.id === scoreAnswer.id), initial.score.checks.find(c => c.id === scoreAnswer.id));
  assert.deepEqual(final.score.riskChecks[0], initial.score.riskChecks[0]); assert.equal(final.review.riskReturned, 9);
  assert.equal(final.review.summary, initial.review.summary);
  for (const extra of [{ scoreChecks: [{ ...scoreAnswer, status: 'pass' }] }, { readinessChecks: [unknownChecklist[0]] }, { riskChecks: [response.riskChecks[0]] }, { findings: [finding] }]) {
    const result = applyReview(initial, prepared, JSON.stringify({ ...response, riskChecks: [], ...extra }), 'fixture');
    assert.deepEqual(result.score, initial.score); assert.deepEqual(result.readiness, initial.readiness); assert.deepEqual(result.findings, initial.findings);
    assert.equal(result.review.rejectedItems.length, 1);
  }
});

const parent = { rpc: { model: { list: async () => ({ list: [{ id: 'fixture', provider: { kind: 'copilot' } }] }) } } };
async function run(server, extra = {}) {
  await fetch(`${server.url}api/models`);
  assert.equal((await fetch(`${server.url}api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://github.com/a/b', ai: true, model: 'fixture', ...extra }) })).status, 202);
}
async function poll(server, predicate) {
  for (let i = 0; i < 200; i++) { const state = await (await fetch(`${server.url}api/state`)).json(); if (predicate(state)) return state; await new Promise(r => setTimeout(r, 10)); }
  throw new Error('Audit did not settle');
}

test('server repairs unreadable first responses once and passes a schema on both requests', async t => {
  for (const raw of ['{"summary":"private fragment",', 'null', '[]', '', undefined, 'x'.repeat(120001)]) {
    let calls = 0;
    const server = await startServer({ parent, collect: async () => snapshot, review: async (_parent, _model, prompt, options) => {
      assert.equal(options.responseSchema.type, 'object');
      if (++calls === 1) return raw;
      assert.match(prompt, /Previous answers/); assert.match(prompt, /targeted follow-up/); assert.doesNotMatch(prompt, /private fragment/);
      return JSON.stringify({ ...response, scoreChecks: unknownScores, readinessChecks: [] });
    } }); t.after(() => server.close());
    await run(server);
    const state = await poll(server, state => state.phase === 'complete');
    assert.equal(calls, 2); assert.equal(state.report.review.state, 'complete');
    assert.equal(state.report.review.scoreReturned, unknownScores.length); assert.equal(state.report.review.checklistTotal, 0);
    assert.equal(state.report.review.rejectedItems.length, 1);
  }
});

test('server repairs only the malformed section and preserves its valid neighbors', async t => {
  let calls = 0;
  const server = await startServer({ parent, collect: async () => snapshot, review: async (_parent, _model, _prompt, { responseSchema }) => {
    if (++calls === 1) return JSON.stringify({ ...response, scoreChecks: [scoreAnswer, ...unknownScores.filter(c => c.id !== scoreAnswer.id)], readinessChecks: {} });
    assert.equal(responseSchema.properties.scoreChecks.items.properties.id.enum, undefined);
    assert.equal(responseSchema.properties.riskChecks.items.properties.id.enum, undefined);
    return JSON.stringify({ ...response, riskChecks: [], scoreChecks: [], readinessChecks: assessableChecklist });
  } }); t.after(() => server.close());
  await run(server, { extendedChecklist: true });
  const state = await poll(server, state => state.phase === 'complete');
  assert.equal(calls, 2); assert.equal(state.report.review.state, 'complete');
  assert.equal(state.report.score.checks.find(c => c.id === scoreAnswer.id).earned, 4);
});

test('an unreadable follow-up stops at two attempts and keeps valid first-pass results', async t => {
  let calls = 0;
  const server = await startServer({ parent, collect: async () => snapshot, review: async () => ++calls === 1 ? JSON.stringify({ ...response, scoreChecks: [scoreAnswer] }) : '{truncated' }); t.after(() => server.close());
  await run(server);
  const state = await poll(server, state => state.phase === 'complete');
  assert.equal(calls, 2); assert.equal(state.report.review.state, 'failed');
  assert.equal(state.report.review.scoreReturned, 1); assert.equal(state.report.review.attempts, 2);
  assert.equal(state.report.score.checks.find(c => c.id === scoreAnswer.id).earned, 4);
});
test('server repairs missing assessments once with the same identity and preserves earlier answers', async t => {
  let calls = 0;
  const server = await startServer({ parent, collect: async () => ({ ...snapshot, authIdentity: { login: 'owner' } }), review: async (host, model, prompt, options) => {
    calls++; assert.equal(model, 'fixture'); assert.equal(options.sourceIdentity.login, 'owner');
    if (calls === 1) return JSON.stringify({ ...response, scoreChecks: [scoreAnswer] });
    assert.match(prompt, /targeted follow-up/); assert.ok(!/Assess each fixed scoring criterion exactly once: \[[^\]]*"id":"instruction-quality"/.test(prompt));
    return JSON.stringify({ scoreChecks: unknownScores.filter(c => c.id !== scoreAnswer.id) });
  } }); t.after(() => server.close());
  await run(server); const state = await poll(server, s => s.phase === 'complete');
  assert.equal(calls, 2); assert.equal(state.report.review.state, 'complete'); assert.equal(state.report.review.attempts, 2);
  assert.equal(state.report.review.scoreReturned, unknownScores.length); assert.equal(state.report.review.checklistTotal, 0);
  assert.equal(state.report.score.checks.find(c => c.id === scoreAnswer.id).earned, 4);
  const logs = await (await fetch(`${server.url}api/logs`)).json(); assert.ok(logs.entries.some(e => e.event === 'review.followup'));
});

test('server completes a fully assessed response with an invalid finding without another model call', async t => {
  let calls = 0;
  const server = await startServer({ parent, collect: async () => snapshot, review: async () => {
    calls++; return JSON.stringify({ ...response, findings: [finding, { ...finding, citations: [] }], scoreChecks: unknownScores });
  } }); t.after(() => server.close());
  await run(server); const state = await poll(server, s => s.phase === 'complete');
  assert.equal(calls, 1); assert.equal(state.report.review.state, 'complete');
  assert.equal(state.report.review.scoreReturned, unknownScores.length); assert.equal(state.report.review.checklistTotal, 0);
  assert.equal(state.report.findings.filter(f => f.source === 'Copilot assessment').length, 1);
  assert.match(state.message, /invalid AI items were excluded/);
  const logs = await (await fetch(`${server.url}api/logs`)).json();
  assert.equal(logs.entries.filter(e => e.event === 'review.item-rejected').length, 1);
  assert.equal(logs.entries.some(e => e.event === 'review.failed'), false);
});

test('server requests only rejected scoring and checklist criteria and retains valid answers across repair', async t => {
  let calls = 0;
  const server = await startServer({ parent, collect: async () => snapshot, review: async (_host, _model, prompt) => {
    if (++calls === 1) return JSON.stringify({ ...response, findings: [finding], scoreChecks: [scoreAnswer, ...unknownScores.filter(c => c.id !== scoreAnswer.id).map(c => c.id === 'context-quality' ? { ...c, status: 'pass', citations: [] } : c)], readinessChecks: assessableChecklist.map((c, i) => i ? c : { ...c, status: 'strong', citations: [] }) });
    assert.match(prompt, /Previous answers for the requested criteria failed validation/);
    assert.match(prompt, /context-quality/); assert.ok(prompt.includes(assessableChecklist[0].id));
    assert.ok(!/Assess each fixed scoring criterion exactly once: \[[^\]]*"id":"instruction-quality"/.test(prompt));
    return JSON.stringify({ scoreChecks: [unknownScores.find(c => c.id === 'context-quality')], readinessChecks: [assessableChecklist[0]] });
  } }); t.after(() => server.close());
  await run(server, { extendedChecklist: true }); const state = await poll(server, s => s.phase === 'complete');
  assert.equal(calls, 2); assert.equal(state.report.review.state, 'complete');
  assert.equal(state.report.review.rejectedItems.length, 2);
  assert.equal(state.report.score.checks.find(c => c.id === scoreAnswer.id).earned, 4);
  assert.equal(state.report.findings.filter(f => f.source === 'Copilot assessment').length, 1);
  const logs = await (await fetch(`${server.url}api/logs`)).json();
  assert.equal(logs.entries.filter(e => e.event === 'review.item-rejected').length, 2, 'Do not repeat earlier warnings when applying the follow-up');
  const first = logs.entries.find(e => e.event === 'review.validated');
  assert.equal(first.scoreReturned, unknownScores.length - 1); assert.equal(first.checklistReturned, 58);
  const final = logs.entries.filter(e => e.event === 'review.validated').at(-1);
  assert.equal(final.rejectedCount, 2); assert.equal(final.newRejectedCount, 0);
  assert.equal(final.recoveredCount, 2); assert.equal(final.unresolvedCount, 0);
  assert.match(state.message, /AI answers recovered/);
  assert.ok(logs.entries.some(e => e.event === 'audit.unassessed' && e.criterion === 'ci-health' && e.assessmentSource === 'ai-insufficient-evidence'));
  assert.ok(logs.entries.some(e => e.event === 'audit.unassessed' && e.criterion === 'context-quality' && e.assessmentSource === 'ai-insufficient-evidence'));
});

test('a missing fallback answer is retried and counted in server completion', async t => {
  const custom = { ...snapshot, files: [{ path: 'AGENTS.md', content: 'Run `python -m project_checks verify`: it runs lint checks.', truncated: true }] };
  let calls = 0;
  const server = await startServer({ parent, collect: async () => custom, review: async (_host, _model, _prompt, { responseSchema }) => {
    if (++calls === 1) {
      assert.ok(responseSchema.properties.scoreChecks.items.properties.id.enum.includes('static-checks'));
      return JSON.stringify({ ...response, scoreChecks: unknownScoresFor(custom).filter(c => c.id !== 'static-checks'), readinessChecks: [] });
    }
    assert.deepEqual(responseSchema.properties.scoreChecks.items.properties.id.enum, ['static-checks']);
    return JSON.stringify({ ...response, riskChecks: [], scoreChecks: [{ id: 'static-checks', status: 'pass', reason: 'The documented wrapper includes lint checks, without execution evidence.', citations: [{ path: 'AGENTS.md', line: 1 }] }], readinessChecks: [] });
  } }); t.after(() => server.close());
  await run(server); const state = await poll(server, s => s.phase === 'complete');
  assert.equal(calls, 2); assert.equal(state.report.review.state, 'complete');
  assert.equal(state.report.review.scoreReturned, prepareReview(custom).scoreIds.length); assert.equal(state.report.review.scoreTotal, prepareReview(custom).scoreIds.length);
  assert.equal(state.report.score.checks.find(c => c.id === 'static-checks').earned, 5);
});
test('persistent omissions stop after two attempts and never report a complete review', async t => {
  let calls = 0;
  const server = await startServer({ parent, collect: async () => snapshot, review: async () => { calls++; return JSON.stringify(baseResponse); } }); t.after(() => server.close());
  await run(server); const state = await poll(server, s => s.phase === 'complete');
  assert.equal(calls, 2); assert.equal(state.report.review.state, 'incomplete'); assert.equal(state.report.review.scoreReturned, 0);
  assert.match(state.message, /missing AI assessments/);
  const logs = await (await fetch(`${server.url}api/logs`)).json(); assert.ok(logs.entries.some(e => e.event === 'review.incomplete'));
});
for (const stop of ['failure', 'cancel']) test(`follow-up ${stop} preserves validated first-pass assessments`, async t => {
  let calls = 0, followupStarted;
  const started = new Promise(resolve => { followupStarted = resolve; });
  const server = await startServer({ parent, collect: async () => snapshot, review: async (host, model, prompt, { signal }) => {
    if (++calls === 1) return JSON.stringify({ ...response, scoreChecks: [scoreAnswer] });
    followupStarted();
    if (stop === 'failure') throw new Error('private model detail');
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true }));
  } }); t.after(() => server.close());
  await run(server); await started;
  if (stop === 'cancel') await fetch(`${server.url}api/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const state = await poll(server, s => ['complete', 'cancelled'].includes(s.phase));
  assert.equal(calls, 2); assert.equal(state.report.review.state, stop === 'failure' ? 'failed' : 'cancelled');
  assert.equal(state.report.score.checks.find(c => c.id === scoreAnswer.id).earned, 4);
  assert.equal(state.report.review.scoreReturned, 1); assert.ok(!state.report.review.error.includes('private model detail'));
});
