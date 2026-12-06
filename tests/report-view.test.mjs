import test from 'node:test';
import assert from 'node:assert/strict';
import { findingGroups } from '../src/report-view.mjs';
import { htmlReport } from '../src/html-report.mjs';
import { demoReport } from '../src/demo.mjs';
import { auditSnapshot } from '../src/audit.mjs';

test('findings separate improvements, strengths and AI evidence gaps without reviving old placeholders', () => {
  const report = { findings: [
    { id: 'improve', status: 'Needs attention', source: 'Copilot assessment' },
    { id: 'placeholder', status: 'Unknown', source: 'File inspection' },
    { id: 'strength', status: 'Ready', source: 'Copilot assessment' },
    { id: 'gap', status: 'Unknown', source: 'Copilot assessment' },
    { id: 'failed-ci', status: 'Blocked', source: 'File inspection' },
    { id: 'inapplicable', status: 'Not applicable', source: 'File inspection' },
  ] };
  const original = structuredClone(report), groups = findingGroups(report);
  assert.deepEqual(groups.improvements.map(f => f.id), ['failed-ci', 'improve']);
  assert.deepEqual(groups.strengths.map(f => f.id), ['strength']);
  assert.deepEqual(groups.gaps.map(f => f.id), ['gap']);
  assert.deepEqual(report, original);
});

test('coverage distinguishes collected and AI files and escapes paths, errors and group labels', () => {
  const report = demoReport();
  report.coverage.depth = 'deep'; report.coverage.limit = 180; report.coverage.eligibleFiles = 500; report.coverage.notSelected = 320;
  report.coverage.treeComplete = false;
  report.coverage.inspectedFiles[0].path = '<img src=x>';
  report.coverage.inspectedFiles[0].truncated = true;
  report.coverage.groups[0].label = '<svg onload=bad>';
  report.coverage.skipped = [{ path: '<script>bad</script>', reason: '<b>unavailable</b>' }];
  report.coverage.stoppedReason = '<iframe>denied</iframe>';
  const html = htmlReport(report);
  for (const expected of ['Deep inspection: up to 180', '320 eligible files', 'file tree is partial', 'Not selected for AI', '(truncated)', '&lt;img', '&lt;svg', '&lt;script', '&lt;iframe']) assert.ok(html.includes(expected), expected);
  assert.doesNotMatch(html, /<img|<svg|<script|<iframe|<b>unavailable/);
});

test('no recommendations never implies passing checks when the score contains confirmed failures', () => {
  const report = demoReport();
  const files = [
    { path: 'AGENTS.md', content: 'Follow the existing code.' },
    { path: 'README.md', content: '# Fixture\nA small application.' },
    { path: 'package.json', content: JSON.stringify({ scripts: { test: 'echo no test specified' } }) },
  ];
  const actual = auditSnapshot({ repository: report.repository, entries: files.map(f => ({ path: f.path, type: 'blob', size: f.content.length })), files, ci: { available: false, runs: [] }, coverage: { treeComplete: true, skipped: [], limit: 60 }, capturedAt: report.capturedAt });
  assert.equal(actual.findings.length, 0);
  assert.ok(actual.score.checks.some(c => c.status === 'fail'));
  const html = htmlReport(actual);
  assert.match(html, /Review unmet and unassessed checks in the score breakdown/);
  assert.doesNotMatch(html, /No confirmed improvements|No confirmed file or CI problems/);
});
