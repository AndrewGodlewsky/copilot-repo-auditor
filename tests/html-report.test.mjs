import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlReport } from '../src/html-report.mjs';
import { demoReport } from '../src/demo.mjs';

test('standalone HTML contains the full scored report without scripts or external assets', () => {
  const report = demoReport(), html = htmlReport(report);
  for (const value of ['<!doctype html>', '88', 'Strong', 'Synthetic demo', 'Score breakdown', 'Findings', 'Recommended changes', 'What is working', 'Files inspected', 'Agent-facing text inventory', 'Audit coverage', 'AGENTS.md', report.repository.sha]) assert.ok(html.includes(value), value);
  for (const check of report.score.checks) assert.ok(html.includes(check.label.replaceAll('&', '&amp;')));
  for (const check of report.readiness.checks) assert.ok(!html.includes(`id="check-${check.id}"`), check.id);
  assert.doesNotMatch(html, /<script\b|<link\b|<iframe\b|<img\b|\bonclick=/i);
  assert.match(html, /Content-Security-Policy/); assert.match(html, /@media print/);
});

test('HTML escapes repository/model text and rejects unsafe evidence links', () => {
  const report = demoReport(); report.demo = false;
  report.repository.fullName = '<img src=x onerror=alert(1)>';
  report.review.summary = '</style><script>alert(1)</script>';
  report.findings[0].title = '" onmouseover="bad';
  report.findings[0].evidence = [{ path: '<b>secret</b>', url: 'javascript:alert(1)' }, { path: 'safe & path', url: 'https://github.com/a/b/blob/main/a%22.txt' }];
  const html = htmlReport(report);
  assert.ok(html.includes('&lt;script&gt;')); assert.ok(html.includes('&lt;b&gt;secret&lt;/b&gt;'));
  assert.doesNotMatch(html, /<script|<img|href="javascript:|<b>secret/i);
  assert.ok(html.includes('href="https://github.com/a/b/blob/main/a%22.txt"'));
});

test('HTML distinguishes unfinished and failed reviews and includes rejection history', () => {
  const report = demoReport(); report.demo = false; report.score.provisional = true; report.score.unknownPoints = 15;
  report.score.band = { ...report.score.band, description: 'Definitive fixture description' };
  report.review = { state: 'running', model: 'fixture' };
  assert.match(htmlReport(report), /AI review in progress/); assert.match(htmlReport(report), /Provisional score/);
  assert.ok(!htmlReport(report).includes('Definitive fixture description'), 'A provisional score must not claim the final band description is established');
  report.review = { state: 'failed', error: 'Validation failed.', rejectedItems: [{ attempt: 1, code: 'REVIEW_FINDING', message: 'Invalid citation.', validation: { section: 'findings', index: 0, invalidFields: ['citations'] } }] };
  const html = htmlReport(report);
  for (const value of ['AI review failed', 'Validation failed.', 'Excluded AI output', 'Invalid citation.', 'citations']) assert.ok(html.includes(value));
});

test('HTML report renders Recommended next steps directly after Overview and unifies finding priority ordering', async () => {
  const { findingGroups } = await import('../src/report-view.mjs');
  const report = demoReport();
  report.findings = [
    { id: 'f1', category: 'context', status: 'Needs attention', source: 'File inspection', title: 'Static suggestion', detail: 'd', action: 'a', evidence: [] },
    { id: 'f2', category: 'instructions', status: 'Needs attention', source: 'Copilot assessment', title: 'Copilot suggestion', detail: 'd', action: 'a', evidence: [] },
    { id: 'f3', category: 'validation', status: 'Blocked', source: 'File inspection', title: 'Blocked CI', detail: 'd', action: 'a', evidence: [] },
  ];
  assert.deepEqual(findingGroups(report).improvements.map(f => f.id), ['f3', 'f2', 'f1']);
  const html = htmlReport(report);
  assert.ok(html.indexOf('id="overview"') < html.indexOf('id="recommendations"'));
  assert.ok(html.indexOf('id="recommendations"') < html.indexOf('id="score"'));
});

test('score calculation and deduction explanations pluralize 1 point and 1 extra deduction cleanly', async () => {
  const { deductionExplanation, scoreAdjustmentsHtml } = await import('../src/report-view.mjs');
  const text = deductionExplanation({ severity: 1, offset: 0, amount: 1, attribution: 'clear', capped: false });
  assert.ok(text.includes('Severity: 1 point'));
  assert.ok(text.includes('extra deduction: 1 point'));
  const html = scoreAdjustmentsHtml({ score: { value: 79, baseEarned: 80, deductionTotal: 1, ceiling: 79, ceilingReduction: 1, checks: [], deductions: [{ label: 'd', severity: 1, offset: 0, amount: 1, reason: 'r', attribution: 'clear' }], limits: [{ label: 'l', maximum: 79, reason: 'r' }] } }, v => String(v), () => '');
  assert.ok(html.includes('1 extra deduction'));
  assert.ok(!html.includes('1 extra deductions'));
  assert.ok(html.includes('1 point reduction'));
  assert.ok(html.includes('by 1 point after deductions'));
});
