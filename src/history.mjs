import { open, writeFile, mkdir, rename, rm, readdir, lstat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { gzip as gzipCb, gunzip as gunzipCb } from 'node:zlib';
import { promisify } from 'node:util';
import { settingsPath } from './settings.mjs';
import { htmlReport } from './html-report.mjs';
import { safeLink } from './export.mjs';
import { VERSION } from './releases.mjs';
const gzip = promisify(gzipCb);
const gunzip = promisify(gunzipCb);
const MAX_REPORT_GZ_BYTES = 4 * 1024 * 1024;
const MAX_REPORT_JSON_BYTES = 16 * 1024 * 1024;

const ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const states = new Set(['complete', 'incomplete', 'failed', 'cancelled', 'not-run']);
const RETRY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
async function retryRename(from, to) {
  for (let attempt = 0; ; attempt++) {
    try { await rename(from, to); return; }
    catch (error) {
      if (!RETRY_CODES.has(error?.code) || attempt >= 4) throw error;
      await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
    }
  }
}
const MAX_HTML_BYTES = 8 * 1024 * 1024;
export function legacyHistoryPath() {
  return join(dirname(settingsPath()), 'history');
}
export function historyPath() {
  if (process.platform === 'win32' || process.platform === 'darwin') return legacyHistoryPath();
  const base = process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state');
  return join(base, 'copilot-repo-auditor', 'history');
}

function validRepoUrl(repo) {
  if (repo?.source === 'local' && repo?.url === '') return true;
  if (safeLink(repo?.url)) return true;
  try {
    const u = new URL(repo?.url);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && u.hostname.includes('.') && !/^\d+(?:\.\d+){3}$/.test(u.hostname);
  } catch { return false; }
}
function validateMetadata(value, id) {
  if (value?.version !== 1 || value.id !== id || !ID.test(id) || typeof value.repository?.fullName !== 'string' || !value.repository.fullName || value.repository.fullName.length > 256 || !validRepoUrl(value.repository) || typeof value.repository.sha !== 'string' || value.repository.sha.length > 64 || typeof value.repository.branch !== 'string' || value.repository.branch.length > 256 || typeof value.repository.private !== 'boolean' || !Number.isFinite(Date.parse(value.scannedAt)) || !Number.isFinite(Date.parse(value.savedAt)) || !Number.isInteger(value.score) || value.score < 0 || value.score > 100 || typeof value.band !== 'string' || value.band.length > 64 || typeof value.provisional !== 'boolean' || !states.has(value.reviewState)) throw new Error('Invalid saved report metadata.');
  if (value.rubricVersion !== undefined && (typeof value.rubricVersion !== 'string' || !/^[a-zA-Z0-9.+-]{1,64}$/.test(value.rubricVersion))) throw new Error('Invalid saved rubric version.');
  if (value.pluginVersion !== undefined && (typeof value.pluginVersion !== 'string' || value.pluginVersion.length > 64)) throw new Error('Invalid saved plugin version.');
  if (value.hasReport !== undefined && typeof value.hasReport !== 'boolean') throw new Error('Invalid saved report flag.');
  return value;
}
async function fileInfo(path, maximum) {
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink() || info.size > maximum) throw new Error('Invalid saved report file.');
}
async function boundedReadBuffer(path, maximum) {
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW || 0);
  const handle = await open(path, flags);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maximum) throw new Error('Invalid saved report file.');
    const buf = Buffer.allocUnsafe(info.size);
    let offset = 0;
    while (offset < info.size) {
      const { bytesRead } = await handle.read(buf, offset, info.size - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    return buf.subarray(0, offset);
  } finally {
    await handle.close();
  }
}
async function boundedRead(path, maximum) {
  return (await boundedReadBuffer(path, maximum)).toString('utf8');
}

export function createHistoryStore(directory = historyPath(), options = {}) {
  const root = resolve(directory);
  const defaultLegacy = directory === historyPath() && process.platform !== 'win32' && process.platform !== 'darwin' ? resolve(legacyHistoryPath()) : null;
  const legacyRoot = options.legacyDirectory ? resolve(options.legacyDirectory) : defaultLegacy;
  let migrated = !legacyRoot || legacyRoot === root;
  const metaCache = new Map();
  const pathFor = id => {
    if (typeof id !== 'string' || !ID.test(id)) throw new Error('Invalid saved report ID.');
    return join(root, id);
  };
  async function ensureMigrated() {
    if (migrated) return;
    migrated = true;
    let items;
    try { items = await readdir(legacyRoot, { withFileTypes: true }); }
    catch { return; }
    const candidates = items.filter(item => ID.test(item.name));
    if (!candidates.length) return;
    await mkdir(root, { recursive: true, mode: 0o700 });
    for (const item of candidates) {
      const from = join(legacyRoot, item.name), to = join(root, item.name);
      try {
        const info = await lstat(from);
        if (!info.isDirectory() || info.isSymbolicLink()) continue;
        await retryRename(from, to);
      } catch (error) {
        if (error?.code === 'EXDEV') {
          try {
            const metaText = await boundedRead(join(from, 'metadata.json'), 8192);
            validateMetadata(JSON.parse(metaText), item.name);
            const htmlText = await boundedRead(join(from, 'report.html'), MAX_HTML_BYTES);
            const staging = join(root, `.tmp-mig-${item.name}`);
            try {
              await mkdir(staging, { mode: 0o700 });
              await writeFile(join(staging, 'metadata.json'), metaText, { mode: 0o600, flag: 'wx' });
              await writeFile(join(staging, 'report.html'), htmlText, { mode: 0o600, flag: 'wx' });
              await retryRename(staging, to);
              await rm(from, { recursive: true, force: true, maxRetries: 2, retryDelay: 50 }).catch(() => {});
            } finally {
              await rm(staging, { recursive: true, force: true, maxRetries: 2, retryDelay: 50 }).catch(() => {});
            }
          } catch {}
        }
      }
    }
  }
  const metadataFor = async id => {
    const path = pathFor(id), info = await lstat(path);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Invalid saved report directory.');
    const metaPath = join(path, 'metadata.json');
    const metaInfo = await lstat(metaPath);
    if (!metaInfo.isFile() || metaInfo.isSymbolicLink() || metaInfo.size > 8192) throw new Error('Invalid saved report file.');
    const cached = metaCache.get(id);
    if (cached && cached.mtimeMs === metaInfo.mtimeMs && cached.size === metaInfo.size) return structuredClone(cached.metadata);
    const metadata = validateMetadata(JSON.parse(await boundedRead(metaPath, 8192)), id);
    metaCache.set(id, { mtimeMs: metaInfo.mtimeMs, size: metaInfo.size, metadata });
    return structuredClone(metadata);
  };
  return {
    async save(report) {
      if (report.demo || !states.has(report.review.state)) throw new Error('Only finished real audit reports can be saved.');
      const id = randomUUID(), destination = pathFor(id), staging = join(root, `.tmp-${id}`);
      const metadata = validateMetadata({ version: 1, id, repository: { fullName: report.repository.fullName, url: report.repository.url || '', ...(report.repository.source ? { source: report.repository.source } : {}), sha: report.repository.sha, branch: report.repository.branch, private: !!report.repository.private }, scannedAt: report.capturedAt, savedAt: new Date().toISOString(), score: report.score.value, band: report.score.band.label, provisional: report.score.provisional, reviewState: report.review.state, rubricVersion: report.rubricVersion || report.score.version, pluginVersion: VERSION, hasReport: true }, id);
      const html = htmlReport(report), json = JSON.stringify(metadata);
      const reportGz = await gzip(Buffer.from(JSON.stringify(report), 'utf8'));
      if (Buffer.byteLength(html) > MAX_HTML_BYTES || Buffer.byteLength(json) > 8192 || reportGz.length > MAX_REPORT_GZ_BYTES) throw new Error('The report exceeds the local history size limit. Download the current report instead.');
      try {
        await mkdir(root, { recursive: true, mode: 0o700 }); await mkdir(staging, { mode: 0o700 });
        await writeFile(join(staging, 'report.html'), html, { mode: 0o600, flag: 'wx' });
        await writeFile(join(staging, 'report.json.gz'), reportGz, { mode: 0o600, flag: 'wx' });
        await writeFile(join(staging, 'metadata.json'), json, { mode: 0o600, flag: 'wx' });
        await retryRename(staging, destination);
        return metadata;
      } finally {
        if (dirname(staging) !== root) throw new Error('Invalid history cleanup path.');
        await rm(staging, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(() => {});
      }
    },
    async list() {
      await ensureMigrated();
      let directories;
      try { directories = await readdir(root, { withFileTypes: true }); }
      catch (error) { if (error.code === 'ENOENT') return { entries: [], skipped: 0 }; throw error; }
      const validNames = [], seen = new Set();
      for (const directory of directories) {
        if (directory.name.startsWith('.tmp-')) {
          try { const info = await lstat(join(root, directory.name)); if (Date.now() - info.mtimeMs > 3600000) await rm(join(root, directory.name), { recursive: true, force: true, maxRetries: 2, retryDelay: 50 }).catch(() => {}); } catch {}
          continue;
        }
        if (ID.test(directory.name)) { validNames.push(directory.name); seen.add(directory.name); }
      }
      for (const id of metaCache.keys()) if (!seen.has(id)) metaCache.delete(id);
      const entries = []; let skipped = 0, cursor = 0;
      const workerCount = Math.min(16, validNames.length);
      await Promise.all(Array.from({ length: workerCount }, async () => {
        while (cursor < validNames.length) {
          const name = validNames[cursor++];
          try {
            const metadata = await metadataFor(name);
            await fileInfo(join(pathFor(name), 'report.html'), MAX_HTML_BYTES);
            entries.push(metadata);
          } catch { metaCache.delete(name); skipped++; }
        }
      }));
      entries.sort((a, b) => Date.parse(b.scannedAt) - Date.parse(a.scannedAt) || Date.parse(b.savedAt) - Date.parse(a.savedAt) || a.id.localeCompare(b.id));
      return { entries, skipped };
    },
    async read(id) {
      const metadata = await metadataFor(id);
      return { metadata, html: await boundedRead(join(pathFor(id), 'report.html'), MAX_HTML_BYTES) };
    },
    async readReport(id) {
      const metadata = await metadataFor(id);
      const compressed = await boundedReadBuffer(join(pathFor(id), 'report.json.gz'), MAX_REPORT_GZ_BYTES);
      const raw = (await gunzip(compressed, { maxOutputLength: MAX_REPORT_JSON_BYTES })).toString('utf8');
      const report = JSON.parse(raw);
      if (!report || typeof report !== 'object' || !report.repository || !report.score) throw new Error('Invalid saved report JSON.');
      return { metadata, report };
    },
    async remove(id) {
      const path = pathFor(id); await metadataFor(id);
      if (dirname(path) !== root) throw new Error('Invalid history removal path.');
      await rm(path, { recursive: true, maxRetries: 3, retryDelay: 100 });
      metaCache.delete(id);
    },
    async clear() {
      let directories;
      try { directories = await readdir(root, { withFileTypes: true }); }
      catch (error) { if (error.code === 'ENOENT') return 0; throw error; }
      let removed = 0;
      for (const directory of directories) {
        if (!ID.test(directory.name)) continue;
        const target = pathFor(directory.name);
        if (dirname(target) !== root) continue;
        await rm(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
        metaCache.delete(directory.name);
        removed++;
      }
      return removed;
    },
  };
}
