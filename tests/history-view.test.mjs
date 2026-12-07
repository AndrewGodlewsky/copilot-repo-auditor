import test from 'node:test';
import assert from 'node:assert/strict';
import { historyView, compareReports } from '../panel/history.js';

const scan = (id, repo, date, score, reviewState) => ({ id, repository: { fullName: repo }, scannedAt: date, savedAt: date, score, reviewState });
const entries = [scan('a', 'Owner/Project', '2026-12-01T12:00:00Z', 25, 'failed'), scan('b', 'owner/project', '2026-12-03T12:00:00Z', 75, 'complete'), scan('c', 'Other/Tool', '2026-12-02T12:00:00Z', 50, 'not-run'), scan('d', 'Other/Tool', '2026-12-04T12:00:00Z', 75, 'complete')];

test('history searches repositories without case sensitivity and combines review filters', () => {
  const result = historyView(entries, { query: ' OWNER/ ', review: 'complete' });
  assert.deepEqual(result.matches.map(e => e.id), ['b']);
  assert.equal(result.scans, 4); assert.equal(result.repositories, 2); assert.equal(result.latest, entries[3].scannedAt);
  assert.deepEqual(historyView(entries, { review: 'not-run' }).matches.map(e => e.id), ['c']);
  assert.deepEqual(historyView(entries, { query: 'absent' }).matches, []);
});
test('history sorts deterministically without mutating stored scores or source order', () => {
  const original = structuredClone(entries);
  for (const [sort, ids] of [['newest', ['d', 'b', 'c', 'a']], ['oldest', ['a', 'c', 'b', 'd']], ['highest', ['d', 'b', 'c', 'a']], ['lowest', ['a', 'c', 'd', 'b']]]) assert.deepEqual(historyView(entries, { sort }).matches.map(e => e.id), ids);
  assert.deepEqual(entries, original);
  assert.deepEqual(historyView([]), { matches: [], scans: 0, repositories: 0, latest: undefined });
});
test('compareReports computes score delta, rubric mismatch, changed checks, and resolved vs new findings', () => {
  const older = {
    rubricVersion: '0.4.0',
    score: { value: 60, checks: [{ id: 'readme', label: 'README', status: 'fail', earned: 0, weight: 5 }, { id: 'tests', label: 'Tests', status: 'pass', earned: 10, weight: 10 }] },
    findings: [{ category: 'context', status: 'Needs attention', title: 'Add README' }],
  };
  const newer = {
    rubricVersion: '0.5.0',
    score: { value: 85, checks: [{ id: 'readme', label: 'README', status: 'pass', earned: 5, weight: 5 }, { id: 'tests', label: 'Tests', status: 'pass', earned: 10, weight: 10 }] },
    findings: [{ category: 'validation', status: 'Blocked', title: 'Fix CI' }],
  };
  const diff = compareReports(older, newer);
  assert.equal(diff.scoreDelta, 25);
  assert.equal(diff.rubricMismatch, true);
  assert.equal(diff.changedChecks.length, 1);
  assert.equal(diff.changedChecks[0].id, 'readme');
  assert.equal(diff.changedChecks[0].improved, true);
  assert.deepEqual(diff.resolvedFindings.map(f => f.title), ['Add README']);
  assert.deepEqual(diff.newFindings.map(f => f.title), ['Fix CI']);
});
