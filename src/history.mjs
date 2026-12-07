import { readFile, writeFile, mkdir, rename, rm, readdir, lstat } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { settingsPath } from './settings.mjs';
import { htmlReport } from './html-report.mjs';
import { safeLink } from './export.mjs';
import { VERSION } from './releases.mjs';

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
export const historyPath = () => join(dirname(settingsPath()), 'history');

function validateMetadata(value, id) {
  if (value?.version !== 1 || value.id !== id || !ID.test(id) || typeof value.repository?.fullName !== 'string' || !value.repository.fullName || value.repository.fullName.length > 256 || !safeLink(value.repository.url) || typeof value.repository.sha !== 'string' || !Number.isFinite(Date.parse(value.scannedAt)) || !Number.isFinite(Date.parse(value.savedAt)) || !Number.isInteger(value.score) || value.score < 0 || value.score > 100 || typeof value.band !== 'string' || typeof value.provisional !== 'boolean' || !states.has(value.reviewState)) throw new Error('Invalid saved report metadata.');
  if (value.rubricVersion !== undefined && (typeof value.rubricVersion !== 'string' || !/^[a-zA-Z0-9.+-]{1,64}$/.test(value.rubricVersion))) throw new Error('Invalid saved rubric version.');
  return value;
}
async function fileInfo(path, maximum) {
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink() || info.size > maximum) throw new Error('Invalid saved report file.');
}
async function boundedRead(path, maximum) { await fileInfo(path, maximum); return readFile(path, 'utf8'); }

export function createHistoryStore(directory = historyPath()) {
  const root = resolve(directory);
  const metaCache = new Map();
  const pathFor = id => {
    if (typeof id !== 'string' || !ID.test(id)) throw new Error('Invalid saved report ID.');
    return join(root, id);
  };
  const metadataFor = async id => {
    const path = pathFor(id), info = await lstat(path);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Invalid saved report directory.');
    const metaPath = join(path, 'metadata.json');
    const metaInfo = await lstat(metaPath);
    if (!metaInfo.isFile() || metaInfo.isSymbolicLink() || metaInfo.size > 8192) throw new Error('Invalid saved report file.');
    const cached = metaCache.get(id);
    if (cached && cached.mtimeMs === metaInfo.mtimeMs && cached.size === metaInfo.size) return structuredClone(cached.metadata);
    const metadata = validateMetadata(JSON.parse(await readFile(metaPath, 'utf8')), id);
    metaCache.set(id, { mtimeMs: metaInfo.mtimeMs, size: metaInfo.size, metadata });
    return structuredClone(metadata);
  };
  return {
    async save(report) {
      if (report.demo || !states.has(report.review.state)) throw new Error('Only finished real audit reports can be saved.');
      const id = randomUUID(), destination = pathFor(id), staging = join(root, `.tmp-${id}`);
      const metadata = validateMetadata({ version: 1, id, repository: { fullName: report.repository.fullName, url: report.repository.url, sha: report.repository.sha, branch: report.repository.branch, private: !!report.repository.private }, scannedAt: report.capturedAt, savedAt: new Date().toISOString(), score: report.score.value, band: report.score.band.label, provisional: report.score.provisional, reviewState: report.review.state, rubricVersion: report.rubricVersion || report.score.version, pluginVersion: VERSION }, id);
      const html = htmlReport(report), json = JSON.stringify(metadata);
      if (Buffer.byteLength(html) > MAX_HTML_BYTES || Buffer.byteLength(json) > 8192) throw new Error('The report exceeds the local history size limit. Download the current report instead.');
      try {
        await mkdir(root, { recursive: true, mode: 0o700 }); await mkdir(staging, { mode: 0o700 });
        await writeFile(join(staging, 'report.html'), html, { mode: 0o600, flag: 'wx' });
        await writeFile(join(staging, 'metadata.json'), json, { mode: 0o600, flag: 'wx' });
        await retryRename(staging, destination);
        return metadata;
      } finally {
        if (dirname(staging) !== root) throw new Error('Invalid history cleanup path.');
        await rm(staging, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(() => {});
      }
    },
    async list() {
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
    async remove(id) {
      const path = pathFor(id); await metadataFor(id);
      if (dirname(path) !== root) throw new Error('Invalid history removal path.');
      await rm(path, { recursive: true, maxRetries: 3, retryDelay: 100 });
      metaCache.delete(id);
    },
  };
}
