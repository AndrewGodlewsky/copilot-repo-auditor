import { VERSION } from './releases.mjs';

const name = 'copilot-repo-auditor';
const spec = `${name}@${name}`;
const version = value => typeof value === 'string' && /^\d+\.\d+\.\d+$/.test(value) ? value : undefined;

export function createPluginUpdater(parent, { runningVersion = VERSION, record = () => {} } = {}) {
  let job, state = { state: 'idle', runningVersion, message: '' };
  const set = (status, message, extra = {}) => { state = { ...state, ...extra, state: status, message }; };
  const installed = async () => {
    const result = await parent.rpc.plugins.list();
    const matches = result?.plugins?.filter(plugin => plugin.name === name && plugin.marketplace === name);
    if (matches?.length !== 1 || !version(matches[0].version)) throw new Error('The installed Repository Auditor version could not be verified. Update it through Copilot Customize.');
    return matches[0].version;
  };
  async function update() {
    const started = performance.now();
    try {
      const before = await installed();
      set('checking', 'Checking for a plugin update…', { installedVersion: before });
      const refreshed = await parent.rpc.plugins.marketplaces.refresh({ name });
      const catalog = refreshed?.results?.find(result => result.name === name);
      if (catalog?.success !== true) throw new Error('Copilot could not refresh the Repository Auditor marketplace.', { cause: typeof catalog?.error === 'string' ? new Error(catalog.error) : undefined });
      const check = await parent.rpc.plugins.checkUpdate({ name, marketplace: name });
      const latestVersion = version(check?.latestVersion);
      state = { ...state, latestVersion };
      if (check?.error || check?.notFetched || typeof check?.updateAvailable !== 'boolean' || !latestVersion) throw new Error('Copilot could not establish whether a plugin update is available.', { cause: typeof check?.error === 'string' ? new Error(check.error) : undefined });
      let warnings = [];
      if (check.updateAvailable) {
        set('installing', `Installing Repository Auditor v${latestVersion}…`, { latestVersion });
        record('plugin.update-installing', { runningVersion, installedVersion: before, latestVersion });
        const result = await parent.rpc.plugins.update({ name: spec });
        warnings = Array.isArray(result?.warnings) ? result.warnings.filter(w => typeof w === 'string').slice(0, 5).map(w => w.slice(0, 700)) : [];
      }
      const after = await installed();
      state = { ...state, installedVersion: after };
      if (after !== latestVersion) throw new Error('The installed version does not match the refreshed catalog. Update through Copilot Customize and start a new session.');
      const restart = after !== runningVersion;
      set(restart ? 'restart-required' : 'current', restart
        ? `v${after} is installed. This page is running v${runningVersion}; start a new Copilot session to activate the update.`
        : `Page reloaded. v${runningVersion} is current.`, { installedVersion: after, latestVersion, warnings });
      record('plugin.update-complete', { runningVersion, installedVersion: after, latestVersion, elapsedMs: Math.round(performance.now() - started), restartRequired: restart, warningCount: warnings.length });
    } catch (error) {
      set('failed', 'Page reloaded, but the plugin update could not be confirmed. Open Show Logs, or update Repository Auditor through Copilot Customize and start a new session.');
      record('plugin.update-failed', { runningVersion, installedVersion: state.installedVersion, latestVersion: state.latestVersion, elapsedMs: Math.round(performance.now() - started), error });
    }
  }
  return {
    get busy() { return !!job; },
    snapshot: () => structuredClone(state),
    start({ busy = false } = {}) {
      if (job) return;
      state = { state: 'idle', runningVersion, message: '' };
      if (busy) { set('deferred', 'Page reloaded. Update check deferred while work is running; use Refresh again after it finishes.'); record('plugin.update-deferred'); return; }
      const api = parent?.rpc?.plugins;
      if (![api?.list, api?.marketplaces?.refresh, api?.checkUpdate, api?.update].every(fn => typeof fn === 'function')) {
        set('unavailable', parent ? 'Page reloaded. Update Repository Auditor through Copilot Customize, then start a new session.' : 'Page reloaded. Plugin updates are available in Copilot desktop.');
        record('plugin.update-unavailable', { runningVersion }); return;
      }
      set('checking', 'Checking for a plugin update…'); record('plugin.update-started', { runningVersion });
      job = update().finally(() => { job = undefined; });
    },
    settled: async () => { await job; },
  };
}
