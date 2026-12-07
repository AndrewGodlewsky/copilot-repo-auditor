import test from 'node:test';
import assert from 'node:assert/strict';
import { inventoryAgentText } from '../src/inventory.mjs';

test('inventory includes instructions, skills, legacy Cursor rules, and architecture/spec docs', () => {
  const paths = ['AGENTS.md', 'README.md', '.cursorrules', '.cursor/rules/api.mdc', '.cursor/rules/tests.md', '.github/skills/review/SKILL.md', '.github/skills/review/references/style.md', 'architecture/decisions.md', 'specs/service.mdx', 'src/app.js', 'vendor/lib/AGENTS.md'];
  const entries = paths.map((path, i) => ({ path, type: 'blob', size: 100 + i }));
  const inventory = inventoryAgentText({ entries, files: [], coverage: { treeComplete: true, skipped: [] } });
  assert.equal(inventory.files.length, 9);
  assert.equal(inventory.files.find(f => f.path === '.github/skills/review/SKILL.md').kind, 'skill');
  assert.equal(inventory.files.find(f => f.path === '.cursorrules').kind, 'rule');
  assert.equal(inventory.files.find(f => f.path === 'AGENTS.md').bytes, 100);
  assert.equal(inventory.complete, true);
});
test('inventory distinguishes file byte size from excerpt size and does not imply unseen text was read', () => {
  const inventory = inventoryAgentText({ entries: [{ path: 'AGENTS.md', type: 'blob', size: 40000 }, { path: 'SKILL.md', type: 'blob', size: 200 }, { path: 'README.md', type: 'blob' }], files: [{ path: 'AGENTS.md', content: 'short excerpt', truncated: true }], coverage: { treeComplete: false, skipped: [{ path: 'SKILL.md', reason: 'Unavailable' }] } });
  assert.equal(inventory.complete, false);
  assert.equal(inventory.files.find(f => f.path === 'AGENTS.md').bytes, 40000);
  assert.equal(inventory.files.find(f => f.path === 'AGENTS.md').inspection, 'excerpt');
  assert.equal(inventory.files.find(f => f.path === 'SKILL.md').inspection, 'unavailable');
  assert.equal(inventory.files.find(f => f.path === 'README.md').bytes, null);
  assert.equal(inventory.files.find(f => f.path === 'README.md').inspection, 'not-read');
});
test('inventory classifies CODEX.md, Windsurf, Cline, and Roo rules consistently', () => {
  const paths = ['CODEX.md', '.windsurfrules', '.clinerules', '.roo/rules/style.md', 'SKILL.md'];
  const inventory = inventoryAgentText({ entries: paths.map(path => ({ path, type: 'blob', size: 50 })), files: [], coverage: { treeComplete: true, skipped: [] } });
  assert.equal(inventory.files.find(f => f.path === 'CODEX.md').kind, 'instructions');
  assert.equal(inventory.files.find(f => f.path === '.windsurfrules').kind, 'rule');
  assert.equal(inventory.files.find(f => f.path === '.clinerules').kind, 'rule');
  assert.equal(inventory.files.find(f => f.path === '.roo/rules/style.md').kind, 'rule');
  assert.equal(inventory.files.find(f => f.path === 'SKILL.md').kind, 'skill');
});
