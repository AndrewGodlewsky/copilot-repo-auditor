import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { scoreCalculation, scoreAdjustmentsHtml, deductionExplanation } from '../src/report-view.mjs';
import { scoreConfidence, scoreUncertainty, reviewIssueSummary } from '../src/assessment.mjs';
import { htmlReport } from '../src/html-report.mjs';
import { markdownReport } from '../src/export.mjs';
import { createHistoryStore } from '../src/history.mjs';
import { historyView, historyRubricLabel, historyComparison } from '../panel/history.js';

const evidence = [{ path: 'AGENTS.md', line: 3, url: 'https://github.com/example/fieldnotes/blob/main/AGENTS.md' }];
function reportFixture() {
  const report = {
    rubricVersion: '0.4.0', capturedAt: '2026-12-06T12:00:00Z',
    repository: { fullName: 'example/fieldnotes', url: 'https://github.com/example/fieldnotes', branch: 'main', sha: 'a'.repeat(40) },
    categories: [{ id: 'instructions', name: 'Agent instructions' }, { id: 'setup', name: 'Setup' }],
    findings: [], limitations: [], review: {},
    coverage: { eligibleFiles: 1, filesRead: 1, notSelected: 0, depth: 'standard', limit: 60, treeComplete: true, oversizedFiles: 0, inspectedFiles: [], skipped: [] },
  };
  report.score = {
    version: '0.4.0', baseEarned: 86, earned: 74, value: 74,
    band: { id: 'reasonable', label: 'Reasonable', description: 'Some preparation remains.' },
    unknownPoints: 0, provisional: true, deductionTotal: 1, ceiling: 74, ceilingReduction: 11,
    checks: [
      { id: 'guidance', category: 'instructions', label: 'Instruction quality', weight: 8, earned: 4, status: 'partial', reviewed: true, review: true, source: 'Copilot assessment', reason: 'An active instruction is obsolete.', evidence },
      { id: 'other', category: 'setup', label: 'Other preparation', weight: 92, earned: 82, status: 'partial', source: 'File inspection', reason: 'Other checks.', evidence: [] },
    ],
    deductions: [
      { id: 'stale-guidance', label: 'Stale primary guidance', severity: 5, offset: 4, amount: 1, reason: 'The prescribed command targets a removed script.', evidence, attribution: 'supported', causes: ['stale-guidance'] },
      { id: 'obsolete-example', label: 'Obsolete canonical example', severity: 5, offset: 5, amount: 0, reason: 'The linked example contradicts the current contract.', evidence, attribution: 'supported', causes: ['obsolete-example'] },
    ],
    limits: [{ id: 'harmful-direction', label: 'Materially incorrect guidance', maximum: 74, reason: 'The active directive contradicts the current contract.', evidence }],
    riskUnknownCount: 1,
    riskChecks: [
      { id: 'stale-guidance', label: 'Stale guidance', status: 'observed', reviewed: true, reason: 'A removed script is still prescribed.', evidence },
      { id: 'verification-bypass', label: 'Verification bypass', status: 'not-observed', reviewed: true, reason: 'No directive to bypass primary verification was found.', evidence: [] },
      { id: 'setup-blocked', label: 'Blocked setup', status: 'unknown', reviewed: false, reason: 'An AI answer is still missing.', evidence: [] },
    ],
  };
  report.review = { ...report.review, state: 'incomplete', attempts: 1, scoreTotal: 1, scoreReturned: 1, checklistTotal: 62, checklistReturned: 62, riskTotal: 3, riskReturned: 2 };
  return report;
}

test('panel shared rendering and offline exports distinguish base points, deductions and ceiling', () => {
  const report = reportFixture();
  assert.deepEqual(scoreCalculation(report.score), { base: 86, deductions: 1, beforeLimit: 85, ceiling: 74, reduction: 11 });
  const shared = scoreAdjustmentsHtml(report, String, () => '');
  const html = htmlReport(report), markdown = markdownReport(report);
  for (const text of [shared, html]) {
    assert.match(text, /86 base points/); assert.match(text, /1 extra deductions = 85 before readiness limits/);
    assert.match(text, /Maximum 74; 11 point reduction/); assert.match(text, /Final score: 74\/100/);
    assert.match(text, /existing loss credited: 4 points; extra deduction: 1 points/);
    assert.match(text, /existing loss credited: 5 points; extra deduction: 0 points/);
    assert.match(text, /no points are deducted again/);
    assert.match(text, /The linked example contradicts the current contract/);
    assert.match(text, /Unknown risks|unknown risks/);
  }
  assert.match(markdown, /Base points: 86\/100 − extra deductions: 1 = 85/);
  assert.match(markdown, /maximum 74; 11 point reduction/);
  assert.match(markdown, /\*\*Final score: 74\/100\*\*/);
  assert.match(markdown, /existing loss credited: 5 points; extra deduction: 0 points/);
  assert.match(markdown, /2\/3 risk questions/); assert.match(html, /2\/3 risk questions/);
  assert.match(html, /Rubric 0\.4\.0/);
  assert.equal(JSON.parse(JSON.stringify(report)).score.baseEarned, 86);
  assert.equal(JSON.parse(JSON.stringify(report)).score.deductions[1].amount, 0);
});

test('risk-only uncertainty is provisional without inventing unassessed weighted points or failures', () => {
  const report = reportFixture();
  assert.equal(scoreConfidence(report.score), '1 risk question(s) unresolved');
  assert.match(scoreUncertainty(report), /1 risk question\(s\) await AI answers/);
  assert.doesNotMatch(scoreUncertainty(report), /0 points/);
  for (const output of [htmlReport(report), markdownReport(report)]) {
    assert.doesNotMatch(output, /0 points (?:remain|are|not yet) unassessed/);
    assert.match(output, /Unknown risks cause no deduction or readiness limit/);
    assert.match(output, /Needs evidence/);
    assert.match(output, /Not observed (?:means|in the sample)/);
  }
  report.score.riskChecks[2].reviewed = true;
  assert.match(scoreUncertainty(report), /reviewed but need more evidence/);
});

test('zero deductions explain unresolved attribution or the deduction cap accurately', () => {
  const deduction = { ...reportFixture().score.deductions[0], offset: 0, amount: 0 };
  assert.match(deductionExplanation({ ...deduction, attribution: 'unclear' }), /Attribution is unresolved/);
  assert.doesNotMatch(deductionExplanation({ ...deduction, attribution: 'unclear' }), /already cover/);
  assert.match(deductionExplanation({ ...deduction, capped: true }), /20-point total deduction cap/);
  assert.doesNotMatch(deductionExplanation({ ...deduction, capped: true }), /already cover/);
});

test('only the supplied strictest ceiling is applied and a zero floor is disclosed', () => {
  const report = reportFixture();
  report.score.limits.push({ id: 'setup-blocked', label: 'Primary setup blocked', maximum: 49, reason: 'The required setup cannot complete.', evidence });
  report.score.ceiling = 49; report.score.ceilingReduction = 36; report.score.value = 49; report.score.earned = 49;
  assert.match(htmlReport(report), /Maximum 49; 36 point reduction/);
  assert.match(markdownReport(report), /maximum 49; 36 point reduction/);
  report.score.baseEarned = 3; report.score.deductionTotal = 10; report.score.ceilingReduction = 0; report.score.value = 0; report.score.earned = 0;
  assert.equal(scoreCalculation(report.score).beforeLimit, 0);
  assert.match(htmlReport(report), /0 before readiness limits \(floored at zero\)/);
  assert.match(markdownReport(report), /0 before readiness limits \(floored at zero\)/);
});

test('observed concerns with unclear attribution keep the score provisional without an extra deduction', () => {
  const report = reportFixture();
  report.score.riskChecks[2].status = 'not-observed'; report.score.riskChecks[2].reviewed = true;
  report.score.deductions[0].attribution = 'unclear'; report.score.deductions[0].amount = 0;
  assert.equal(scoreConfidence(report.score), '1 risk question(s) unresolved');
  assert.match(scoreUncertainty(report), /Score attribution remains unresolved for observed concerns; they add no extra deduction/);
  assert.doesNotMatch(scoreUncertainty(report), /await AI answers/);
});

test('risk and adjustment text is escaped and only safe GitHub evidence becomes a link', () => {
  const report = reportFixture(), unsafe = '<img src=x onerror=alert(1)>', path = 'a[link](x).md';
  report.score.deductions[0].label = unsafe; report.score.deductions[0].reason = unsafe;
  report.score.deductions[0].evidence = [{ path, url: 'https://github.com/example/repo/blob/main/a(x).md' }, { path: unsafe, url: 'javascript:alert(1)' }];
  report.score.limits[0].reason = unsafe; report.score.riskChecks[2].reason = unsafe;
  const html = htmlReport(report), markdown = markdownReport(report);
  for (const text of [html, markdown]) { assert.doesNotMatch(text, /<img|javascript:alert/); assert.match(text, /&lt;img/); }
  assert.match(html, /href="https:\/\/github\.com\/example\/repo/);
  assert.ok(markdown.includes('a%28x%29.md')); assert.ok(markdown.includes('a\\[link\\]\\(x\\).md'));
});

test('legacy reports retain scoring behavior while risk answers can recover review issues', () => {
  const report = reportFixture();
  report.review.attempts = 2;
  report.review.rejectedItems = [{ attempt: 1, validation: { section: 'riskChecks', criterion: 'stale-guidance' } }];
  assert.equal(reviewIssueSummary(report).recoveredCount, 1);
  report.review.rejectedItems[0].validation.criterion = 'setup-blocked';
  assert.equal(reviewIssueSummary(report).unresolvedCount, 1);
  const legacy = structuredClone(report.score);
  for (const key of ['baseEarned', 'riskChecks', 'riskUnknownCount', 'deductionTotal', 'deductions', 'ceiling', 'ceilingReduction', 'limits']) delete legacy[key];
  legacy.provisional = false;
  assert.equal(scoreAdjustmentsHtml({ score: legacy }, String, () => ''), '');
  assert.equal(scoreConfidence(legacy), 'All scoring checks assessed');
  assert.equal(scoreCalculation(legacy).base, 86);
});

test('history labels rubric versions and warns without changing stored score ordering', () => {
  const entries = [{ id: 'a', score: 88, rubricVersion: '0.3.2', repository: { fullName: 'a/b' }, scannedAt: '2026-12-01', savedAt: '2026-12-01' }, { id: 'b', score: 74, rubricVersion: '0.4.0', repository: { fullName: 'a/b' }, scannedAt: '2026-12-02', savedAt: '2026-12-02' }];
  const original = structuredClone(entries);
  assert.match(historyComparison(entries), /different rubric versions are not directly comparable/);
  assert.deepEqual(historyView(entries, { sort: 'highest' }).matches.map(entry => entry.id), ['a', 'b']);
  assert.deepEqual(entries, original);
  assert.equal(historyRubricLabel(entries[0]), 'Rubric 0.3.2');
  assert.equal(historyRubricLabel({}), 'Rubric not recorded');
  assert.match(historyComparison([{}]), /no recorded rubric version/);
  assert.equal(historyComparison([entries[0]]), '');
});

test('history stores the rubric and reads old metadata without rewriting archived HTML', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'auditor-score-history-'));
  assert.ok(relative(tmpdir(), directory).startsWith('auditor-score-history-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = createHistoryStore(directory), entry = await store.save(reportFixture());
  assert.equal(entry.rubricVersion, '0.4.0');
  const metadataPath = join(directory, entry.id, 'metadata.json'), htmlPath = join(directory, entry.id, 'report.html');
  const originalHtml = await readFile(htmlPath, 'utf8'), metadata = JSON.parse(await readFile(metadataPath, 'utf8'));
  delete metadata.rubricVersion; await writeFile(metadataPath, JSON.stringify(metadata));
  const old = await createHistoryStore(directory).read(entry.id);
  assert.equal(old.metadata.rubricVersion, undefined); assert.equal(old.html, originalHtml);
  assert.equal((await store.list()).skipped, 0);
  assert.equal(await readFile(htmlPath, 'utf8'), originalHtml);
});
