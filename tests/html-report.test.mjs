import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlReport } from '../src/html-report.mjs';
import { demoReport } from '../src/demo.mjs';

test('standalone HTML contains the full scored report without scripts or external assets', () => {
  const report = demoReport(), html = htmlReport(report);
  for (const value of ['<!doctype html>', '88', 'Well prepared for AI development', 'Synthetic demo', 'Score breakdown', 'Findings', 'Readiness checklist', 'Instruction measurements', 'Test evidence', 'Agent-facing text inventory', 'Inspection limits', 'AGENTS.md', report.repository.sha]) assert.ok(html.includes(value), value);
  for (const check of report.score.checks) assert.ok(html.includes(check.label.replaceAll('&', '&amp;')));
  for (const check of report.readiness.checks) assert.ok(html.includes(`id="check-${check.id}"`), check.id);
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
