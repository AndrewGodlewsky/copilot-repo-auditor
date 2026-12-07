import { inspectableEntry } from './github.mjs';

export function agentTextKind(path) {
  if (/(^|\/)(AGENTS|CLAUDE|GEMINI|CODEX)\.md$/i.test(path) || /(^|\/)copilot-instructions\.md$/i.test(path)) return 'instructions';
  if (/(^|\/)SKILL\.md$/i.test(path)) return 'skill';
  if (/(^|\/)(?:\.cursorrules|\.windsurfrules|\.clinerules)$/i.test(path) || /(^|\/)(?:\.cursor|\.claude)\/rules\/.*\.(?:md|mdc)$/i.test(path) || /(^|\/)\.roo\/rules\/[^/]+$/i.test(path) || /\.instructions\.md$/i.test(path)) return 'rule';
  if (/\.(?:md|mdx|markdown)$/i.test(path)) return /(^|\/)skills\//i.test(path) ? 'skill-reference' : 'document';
  return null;
}
export function inventoryAgentText(snapshot) {
  const files = snapshot.entries.filter(inspectableEntry).flatMap(entry => {
    const kind = agentTextKind(entry.path);
    if (!kind) return [];
    const sampled = snapshot.files.find(file => file.path === entry.path);
    const skipped = snapshot.coverage.skipped.find(file => file.path === entry.path);
    return [{ path: entry.path, kind, bytes: Number.isSafeInteger(entry.size) && entry.size >= 0 ? entry.size : null,
      inspection: sampled ? sampled.truncated ? 'excerpt' : 'read' : skipped ? 'unavailable' : 'not-read' }];
  }).sort((a, b) => a.path.localeCompare(b.path));
  return { complete: snapshot.coverage.treeComplete, files, totalKnownBytes: files.reduce((sum, file) => sum + (file.bytes ?? 0), 0), unknownSizes: files.filter(file => file.bytes === null).length,
    note: 'Inventory is based on the observed Git tree. Inspection records collector reads, not agent file-open events or system-context exposure. Claim classification and empirical text-usefulness evaluation are separate steps.' };
}
