import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { open, lstat, realpath, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import { homedir } from 'node:os';
import { LIMITS, FILE_GROUPS, fileRank, inspectableEntry, planInspection } from './github.mjs';
import { patterns } from './patterns.mjs';
import { textMetrics } from './file-metrics.mjs';
import { INSPECTION_DEPTHS } from './preferences.mjs';

const exec = promisify(execFile);

export function isLocalRepositoryTarget(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return false;
  if (trimmed.startsWith('\\\\')) return false;
  return /^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../') || trimmed.startsWith('.\\') || trimmed.startsWith('..\\') || trimmed === '.' || trimmed === '..' || trimmed === '~' || trimmed.startsWith('~/') || trimmed.startsWith('~\\');
}

function expandHome(targetPath) {
  const trimmed = targetPath.trim();
  if (trimmed === '~') return homedir();
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) return join(homedir(), trimmed.slice(2));
  return trimmed;
}

async function gitRead(cwd, args, signal) {
  const { stdout } = await exec('git', ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-C', cwd, ...args], {
    timeout: 15000,
    maxBuffer: 20 * 1024 * 1024,
    windowsHide: true,
    signal,
  });
  return stdout;
}

async function readLocalBounded(absPath, maxBytes) {
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW || 0);
  const handle = await open(absPath, flags);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxBytes) throw new Error('Non-file or oversized content');
    const buf = Buffer.allocUnsafe(info.size);
    let offset = 0;
    while (offset < info.size) {
      const { bytesRead } = await handle.read(buf, offset, info.size - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    const slice = buf.subarray(0, offset);
    if (slice.includes(0)) throw new Error('Binary content');
    return slice.toString('utf8');
  } finally {
    await handle.close();
  }
}

export async function collectLocalRepository(targetPath, { signal, progress = () => {}, depth = 'standard' } = {}) {
  if (!Object.hasOwn(INSPECTION_DEPTHS, depth)) throw new Error('Choose Standard or Deep file inspection.');
  if (!isLocalRepositoryTarget(targetPath)) throw new Error('Enter a valid local Git repository path.');
  signal?.throwIfAborted();
  progress('Resolving local Git repository');
  const candidate = resolve(expandHome(targetPath));
  let dirInfo;
  try { dirInfo = await stat(candidate); } catch { throw new Error('Local repository directory was not found.'); }
  if (!dirInfo.isDirectory()) throw new Error('Local repository path must be a directory.');
  const canonicalCandidate = await realpath(candidate);
  let topLevel;
  try {
    topLevel = (await gitRead(canonicalCandidate, ['rev-parse', '--show-toplevel'], signal)).trim();
  } catch {
    throw new Error('The selected local folder is not inside a Git repository.');
  }
  const repoRoot = await realpath(topLevel);
  let sha = '0'.repeat(40);
  let branch = 'HEAD';
  let dirty = false;
  try { sha = (await gitRead(repoRoot, ['rev-parse', 'HEAD'], signal)).trim(); } catch {}
  try { branch = (await gitRead(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD'], signal)).trim() || 'HEAD'; } catch {}
  try { dirty = Boolean((await gitRead(repoRoot, ['status', '--porcelain'], signal)).trim()); } catch {}
  if (!/^[a-f0-9]{40}$/.test(sha)) sha = '0'.repeat(40);

  progress('Listing local repository files');
  const rawList = await gitRead(repoRoot, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], signal);
  const relPaths = rawList.split('\0').filter(Boolean).slice(0, LIMITS.treeEntries);
  const entries = [];
  const rootPrefix = repoRoot.endsWith(sep) ? repoRoot : `${repoRoot}${sep}`;

  for (const rawRel of relPaths) {
    signal?.throwIfAborted();
    const rel = rawRel.replace(/\\/g, '/');
    if (rel.startsWith('/') || rel.split('/').some(seg => seg === '..' || seg === '.')) continue;
    const abs = resolve(repoRoot, rel);
    if (!abs.startsWith(rootPrefix)) continue;
    try {
      const info = await lstat(abs);
      if (info.isSymbolicLink() || !info.isFile()) continue;
      const realFile = await realpath(abs);
      if (!realFile.startsWith(rootPrefix)) continue;
      entries.push({ path: rel, type: 'blob', mode: '100644', size: info.size });
    } catch {}
  }

  const plan = planInspection(entries, { depth });
  const selected = plan.selected;
  const files = [], skipped = [];
  let done = 0;

  for (const entry of selected) {
    signal?.throwIfAborted();
    const abs = resolve(repoRoot, entry.path);
    try {
      const realFile = await realpath(abs);
      if (!realFile.startsWith(rootPrefix)) throw new Error('Path escapes repository root');
      const maxBytes = patterns.lock.test(entry.path) ? LIMITS.lockFileBytes : LIMITS.fileBytes;
      const original = await readLocalBounded(realFile, maxBytes);
      const text = original.replace(/\r\n?/g, '\n');
      let end = LIMITS.excerptChars;
      if (text.length > end && text.charCodeAt(end - 1) >= 0xd800 && text.charCodeAt(end - 1) <= 0xdbff) end--;
      files.push({ path: entry.path, content: text.slice(0, end), truncated: text.length > end, metrics: textMetrics(original) });
    } catch {
      skipped.push({ path: entry.path, reason: 'Content unavailable, non-text, symlink, or over the size limit' });
    }
    progress(`Reading local files (${++done}/${selected.length})`);
  }

  const repoName = basename(repoRoot) || 'local-repo';
  return {
    repository: {
      fullName: dirty ? `${repoName} (local, uncommitted changes)` : `${repoName} (local)`,
      url: '',
      host: 'local',
      source: 'local',
      private: true,
      branch,
      sha,
      dirty,
      access: 'Local Git repository (read-only)',
    },
    authIdentity: null,
    identityCheck: { reason: 'not-applicable' },
    entries,
    files: files.sort((a, b) => a.path.localeCompare(b.path)),
    ci: { available: false, runs: [], reason: 'Local repository audit inspects files on disk and does not query remote GitHub Actions.' },
    coverage: {
      treeComplete: relPaths.length < LIMITS.treeEntries,
      skipped,
      depth,
      limit: plan.limit,
      selected: selected.length,
      eligibleFiles: plan.eligibleFiles,
      oversizedFiles: plan.oversizedFiles,
      notSelected: plan.notSelected,
      stoppedReason: '',
      groups: plan.groups.map(group => ({ ...group, read: files.filter(f => FILE_GROUPS[fileRank(f.path)] === group.label).length })),
    },
    capturedAt: new Date().toISOString(),
  };
}
