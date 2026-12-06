import test from 'node:test';
import assert from 'node:assert/strict';
import { historyView } from '../panel/history.js';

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
