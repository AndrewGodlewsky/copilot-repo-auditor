import test from 'node:test';
import assert from 'node:assert/strict';
import { markdownReport } from '../src/export.mjs';
import { demoReport } from '../src/demo.mjs';
test('export escapes untrusted markup and parentheses in evidence URLs', () => {
  const report = { repository: { fullName: '<img src=x>', sha: 'a' }, categories: [], findings: [{ status: 'Needs attention', source: 'File inspection', title: '<script>bad</script>', detail: '[]()', action: 'hello', evidence: [{ path: 'a).md', url: 'https://github.com/a/b/blob/main/a).md' }] }], review: { state: 'not-run' }, limitations: [] };
  const text = markdownReport(report);
  assert.ok(!text.includes('<script>'));
  assert.ok(text.includes('a%29.md'));
});
test('export includes the same score, band and weighted criteria as the report', () => {
  const report = demoReport(), text = markdownReport(report);
  assert.equal(report.score.value, 88);
  assert.ok(text.includes('88/100'));
  assert.ok(text.includes('Strong'));
  assert.ok(text.includes('Meaningful behavioral tests'));
  assert.ok(text.includes('7.5/15 points; partial'));
  assert.ok(text.includes('Agent-facing text inventory'));
  assert.ok(text.includes('| AGENTS.md | instructions |'));
});
