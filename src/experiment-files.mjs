import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { join, dirname, relative, isAbsolute, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { collectRepository, createGitHubRequest, inspectableEntry } from './github.mjs';
import { agentTextKind } from './inventory.mjs';

const exec = promisify(execFile);
export const EXPERIMENT_LIMITS = Object.freeze({ files: 600, bytes: 10 * 1024 * 1024, fileBytes: 1024 * 1024, textBytes: 24000 });
export function safePath(path) {
  if (typeof path !== 'string' || path.length > 220 || path.split('/').some(p => !p || p === '.' || p === '..' || /^\.git$/i.test(p) || /^\.repo-auditor-/i.test(p) || /[. ]$/.test(p) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(p)) || /[\\:\x00-\x1f\x7f]/.test(path)) throw new Error('Unsupported or unsafe repository path.');
  return path;
}
export function validateFiles(files) {
  if (!Array.isArray(files) || files.length > EXPERIMENT_LIMITS.files) throw new Error('Experiment file limit exceeded.');
  const names = new Set(); let bytes = 0;
  for (const f of files) {
    safePath(f.path); const key = f.path.toLowerCase();
    if (names.has(key) || files.some(other => other !== f && other.path.toLowerCase().startsWith(`${key}/`))) throw new Error('Conflicting repository paths.');
    names.add(key);
    if (typeof f.content !== 'string' || !['utf8', 'base64'].includes(f.encoding) || !['100644', '100755'].includes(f.mode)) throw new Error('Invalid experiment file.');
    const length = Buffer.byteLength(f.content, f.encoding);
    if (length > EXPERIMENT_LIMITS.fileBytes) throw new Error(`File exceeds experiment limit: ${f.path}`);
    bytes += length;
  }
  if (bytes > EXPERIMENT_LIMITS.bytes) throw new Error('Experiment repository exceeds 10 MiB.');
  return files;
}
export const digest = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
export function codeFingerprint(files) { return digest(files.filter(f => !agentTextKind(f.path)).sort((a, b) => a.path.localeCompare(b.path))); }
export function editFiles(files, edits, { textOnly = false, codeOnly = false } = {}) {
  if (!Array.isArray(edits) || edits.length > 150) throw new Error('Invalid file edits.');
  const result = new Map(files.map(f => [f.path, { ...f }])), seen = new Set();
  for (const edit of edits) {
    safePath(edit.path);
    if (seen.has(edit.path) || textOnly && !agentTextKind(edit.path) || codeOnly && agentTextKind(edit.path)) throw new Error('Edit crosses the allowed file boundary.');
    seen.add(edit.path);
    if (edit.content === null) result.delete(edit.path);
    else {
      if (typeof edit.content !== 'string' || edit.content.includes('\0')) throw new Error('Edits must contain UTF-8 text.');
      if (result.get(edit.path)?.encoding === 'base64') throw new Error('Binary edits are not supported.');
      result.set(edit.path, { path: edit.path, content: edit.content, encoding: 'utf8', mode: result.get(edit.path)?.mode || '100644' });
    }
  }
  return validateFiles([...result.values()].sort((a, b) => a.path.localeCompare(b.path)));
}
export async function loadExperimentRepository(url, { signal, progress = () => {}, request } = {}) {
  request ??= await createGitHubRequest(signal);
  const snapshot = await collectRepository(url, { signal, request, progress });
  if (!snapshot.coverage.treeComplete) throw new Error('Experiments require a complete repository tree.');
  const entries = snapshot.entries.filter(e => e.type !== 'tree');
  if (entries.length > EXPERIMENT_LIMITS.files || entries.some(e => !inspectableEntry(e) || !['100644', '100755'].includes(e.mode) || !Number.isSafeInteger(e.size) || e.size > EXPERIMENT_LIMITS.fileBytes) || entries.reduce((n, e) => n + e.size, 0) > EXPERIMENT_LIMITS.bytes) throw new Error('Experiment requires at most 600 regular files / 10 MiB, without symlinks, submodules, vendored/build folders, or secret files. No partial experiment was started.');
  const files = []; let next = 0, failure;
  await Promise.all(Array.from({ length: Math.min(4, entries.length) }, async () => {
    while (next < entries.length && !failure) {
      signal?.throwIfAborted(); const entry = entries[next++]; safePath(entry.path);
      const blob = await request(`/repos/${snapshot.repository.fullName}/git/blobs/${entry.sha}`);
      if (blob.encoding !== 'base64' || typeof blob.content !== 'string') throw new Error('Full blob content unavailable.');
      const bytes = Buffer.from(blob.content, 'base64');
      const sha = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
      if (sha !== entry.sha || bytes.length !== entry.size) throw new Error('Repository content did not match its pinned Git blob.');
      const content = bytes.toString('utf8'), utf8 = !bytes.includes(0) && Buffer.from(content).equals(bytes);
      if (agentTextKind(entry.path) && (!utf8 || bytes.length > EXPERIMENT_LIMITS.textBytes)) throw new Error(`Agent-facing text must be UTF-8 and at most 24 KiB per file: ${entry.path}`);
      files.push({ path: entry.path, content: utf8 ? content : bytes.toString('base64'), encoding: utf8 ? 'utf8' : 'base64', mode: entry.mode });
      progress(`Loading complete experiment files (${files.length}/${entries.length})`);
    }
  }).map(work => work.catch(error => { failure ??= error; })));
  if (failure) throw failure;
  const identity = await request.getIdentity?.();
  if (snapshot.repository.private && (!identity || identity.login !== snapshot.authIdentity?.login || identity.host !== snapshot.authIdentity?.host)) throw new Error('GitHub account changed while collecting the private repository.');
  return { snapshot, files: validateFiles(files.sort((a, b) => a.path.localeCompare(b.path))) };
}
export async function createCommitStore() {
  const directory = await mkdtemp(join(tmpdir(), 'copilot-context-experiment-'));
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null', GIT_TERMINAL_PROMPT: '0' };
  for (const key of Object.keys(env)) if (/^GIT_/i.test(key) && !['GIT_CONFIG_NOSYSTEM', 'GIT_CONFIG_GLOBAL', 'GIT_TERMINAL_PROMPT'].includes(key)) delete env[key];
  const git = async (args, raw = false) => {
    const { stdout } = await exec('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.autocrlf=false', '-c', 'core.fsmonitor=false', '-c', 'commit.gpgSign=false', '-c', 'user.name=Repository Auditor', '-c', 'user.email=auditor@localhost', ...args], { cwd: directory, env, windowsHide: true, timeout: 30000, maxBuffer: 25 * 1024 * 1024 });
    return raw ? stdout : stdout.trim();
  };
  await git(['init', '--quiet']);
  let paths = [];
  return {
    async commit(files) {
      validateFiles(files);
      for (const top of new Set(paths.map(path => safePath(path).split('/')[0]))) {
        const target = join(directory, top), inside = relative(directory, target);
        if (!inside || inside.startsWith('..') || isAbsolute(inside)) throw new Error('Unsafe snapshot reset target.');
        await rm(target, { recursive: true, force: true });
      }
      for (const file of files) { const path = join(directory, safePath(file.path)); await mkdir(dirname(path), { recursive: true }); await writeFile(path, Buffer.from(file.content, file.encoding)); }
      paths = files.map(f => f.path); await git(['add', '--force', '--all', '--', '.']);
      for (const mode of ['100644', '100755']) {
        const names = files.filter(f => f.mode === mode).map(f => f.path);
        if (names.length) await git(['update-index', mode === '100755' ? '--chmod=+x' : '--chmod=-x', '--', ...names]);
      }
      await git(['commit', '--quiet', '--allow-empty', '-m', 'Experiment snapshot']);
      return git(['rev-parse', 'HEAD']);
    },
    async diff(from, to, paths) {
      if (![from, to].every(x => /^[a-f0-9]{40}$/.test(x))) throw new Error('Invalid internal commit.');
      return git(['diff', '--no-ext-diff', '--no-textconv', '--binary', '--full-index', from, to, '--', ...(paths || []).map(safePath)], true);
    },
    async close() {
      const resolved = await realpath(directory), base = await realpath(tmpdir()), inside = relative(base, resolved);
      if (!inside || inside.startsWith('..') || isAbsolute(inside) || !basename(resolved).startsWith('copilot-context-experiment-')) throw new Error('Unsafe experiment cleanup target.');
      await rm(resolved, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}
