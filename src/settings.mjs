import { readFile, writeFile, mkdir, rename, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { DEFAULT_PREFERENCES, validatePreferences } from './preferences.mjs';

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
export function settingsPath() {
  const base = process.platform === 'win32' ? process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local') : process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  return join(base, 'copilot-repo-auditor', 'settings.json');
}
export function createSettingsStore(path = settingsPath()) {
  let queue = Promise.resolve();
  return {
    async load() {
      try {
        const text = await readFile(path, 'utf8');
        if (text.length > 4096) throw new Error('Oversized settings');
        const { version, judgeModel, dockerImage, ...value } = JSON.parse(text);
        if (version !== 1) throw new Error('Unsupported settings version');
        return { settings: validatePreferences(value), warning: '' };
      } catch (error) {
        return { settings: { ...DEFAULT_PREFERENCES }, warning: error.code === 'ENOENT' ? '' : 'Saved settings could not be read. Built-in defaults are shown; saving will replace the saved settings.' };
      }
    },
    save(input) {
      const settings = validatePreferences(input);
      const write = queue.then(async () => {
        const temporary = `${path}.${randomUUID()}.tmp`;
        try {
          await mkdir(dirname(path), { recursive: true, mode: 0o700 });
          await writeFile(temporary, `${JSON.stringify({ version: 1, ...settings }, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
          await retryRename(temporary, path);
          return { ...settings };
        } catch { throw new Error('Settings could not be saved. Check access to the plugin settings folder and try again.'); }
        finally { await rm(temporary, { force: true }).catch(() => {}); }
      });
      queue = write.catch(() => {});
      return write;
    },
  };
}
