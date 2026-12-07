import test from 'node:test';
import assert from 'node:assert/strict';
import { markdownReport, sarifReport, exportFilename, safeLink } from '../src/export.mjs';
import { demoReport } from '../src/demo.mjs';
test('export escapes untrusted markup and parentheses in evidence URLs', () => {
  const report = { repository: { fullName: '<img src=x>', sha: 'a' }, categories: [], findings: [{ status: 'Needs attention', source: 'File inspection', title: '<script>bad</script>', detail: '[]()', action: 'hello', evidence: [{ path: 'a).md', url: 'https://github.com/a/b/blob/main/a).md' }] }], review: { state: 'not-run' }, limitations: [] };
  const text = markdownReport(report);
  assert.ok(!text.includes('<script>'));
  assert.ok(text.includes('a%29.md'));
});
test('export includes the same score, band and weighted criteria as the report', () => {
  const report = demoReport(), text = markdownReport(report);
  assert.equal(report.score.value, 85);
  assert.ok(text.includes('85/100'));
  assert.ok(text.includes('Strong'));
  assert.ok(text.includes('Meaningful behavioral tests'));
  assert.ok(text.includes('8.5/17 points; partial'));
  assert.ok(text.includes('Agent-facing text inventory'));
  assert.ok(text.includes('| AGENTS.md | instructions |'));
});
test('export strips newlines in markdown tables, preserves fallback line numbers, builds safe filenames, and emits SARIF 2.1.0', () => {
  const report = {
    ...demoReport(),
    contextInventory: { complete: true, files: [{ path: 'docs/\nAGENTS.md', kind: 'instructions\r\nfile', bytes: 10, inspection: 'read\nfull' }], note: 'ok' },
    score: { ...demoReport().score, checks: [{ id: 'c1', label: 'Check', earned: 5, weight: 5, status: 'pass', reason: 'ok', evidence: [{ path: 'package.json', line: 12, url: '' }] }] },
    findings: [
      { id: 'ci-block', category: 'validation', status: 'Blocked', source: 'File inspection', title: 'CI failed', detail: 'Tests broke.', action: 'Fix CI.', evidence: [{ path: '.github/workflows/ci.yml', line: 14 }] },
      { id: 'doc-gap', category: 'instructions', status: 'Needs attention', source: 'File inspection', title: 'Missing instructions', detail: 'No AGENTS.md.', action: 'Add AGENTS.md.', evidence: [{ path: 'README.md' }] },
      { id: 'unk-1', category: 'testing', status: 'Unknown', source: 'File inspection', title: 'Partial tree', detail: 'Truncated.', action: 'Re-run.', evidence: [] },
      { id: 'ok-1', category: 'setup', status: 'Ready', source: 'File inspection', title: 'Lockfile found', detail: 'Present.', action: 'Keep updated.', evidence: [{ path: 'package-lock.json' }] },
    ],
  };
  const mdText = markdownReport(report);
  assert.ok(mdText.includes('| docs/ AGENTS.md | instructions file | 10 | read full |'));
  assert.ok(mdText.includes('  - package.json:12'));
  assert.equal(exportFilename({ repository: { fullName: 'org/my repo!?', sha: 'abcdef1234567890' } }, 'sarif'), 'repo-audit-org-my-repo-abcdef1.sarif');
  const sarif = sarifReport(report);
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs.length, 1);
  assert.equal(sarif.runs[0].results.length, 3);
  assert.equal(sarif.runs[0].results[0].level, 'error');
  assert.equal(sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri, '.github/workflows/ci.yml');
  assert.equal(sarif.runs[0].results[0].locations[0].physicalLocation.region.startLine, 14);
  assert.equal(sarif.runs[0].results[1].level, 'warning');
  assert.equal(sarif.runs[0].results[2].level, 'note');
  assert.equal(safeLink('https://github.corp.example.com/a/b', ['github.corp.example.com']), 'https://github.corp.example.com/a/b');
  assert.equal(safeLink('https://evil.test/a/b', ['github.corp.example.com']), '');
});
