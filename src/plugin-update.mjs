import { VERSION } from './releases.mjs';

const name = 'copilot-repo-auditor';
const version = value => typeof value === 'string' && /^\d+\.\d+\.\d+$/.test(value) ? value : undefined;

export function createPluginUpdater(parent, { runningVersion = VERSION, record = () => {}, timeoutMs = 30000 } = {}) {
  let job, passiveJob, passiveChecked = false, controller, state = { state: 'idle', runningVersion, message: '' };
  const set = (status, message, extra = {}) => { state = { ...state, ...extra, state: status, message }; };
  const boundedRpc = (promise, label, signal) => new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => { if (settled) return; settled = true; clearTimeout(timer); signal?.removeEventListener('abort', onAbort); fn(value); };
    const onAbort = () => finish(reject, new Error(`Plugin update cancelled during ${label}.`));
    const timer = setTimeout(() => finish(reject, new Error(`Plugin update timed out during ${label} after ${timeoutMs}ms.`)), timeoutMs);
    timer.unref?.();
    if (signal?.aborted) return onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(promise).then(value => finish(resolve, value), error => finish(reject, error));
  });
  const installedPlugin = async signal => {
    const result = await boundedRpc(parent.rpc.plugins.list(), 'plugins.list', signal);
    const list = Array.isArray(result?.plugins) ? result.plugins : [];
    const exact = list.filter(plugin => plugin.name === name && plugin.marketplace === name);
    const matches = exact.length ? exact : list.filter(plugin => plugin.name === name);
    const marketplace = typeof matches[0]?.marketplace === 'string' && matches[0].marketplace.trim() ? matches[0].marketplace.trim() : name;
    if (matches.length !== 1 || !version(matches[0].version)) throw new Error('The installed Repository Auditor version could not be verified. Update it through Copilot Customize.');
    return { version: matches[0].version, marketplace };
  };
  async function update(signal) {
    const started = performance.now();
    try {
      const { version: before, marketplace } = await installedPlugin(signal);
      set('checking', 'Checking for a plugin update…', { installedVersion: before });
      const refreshed = await boundedRpc(parent.rpc.plugins.marketplaces.refresh({ name: marketplace }), 'marketplaces.refresh', signal);
      const catalog = refreshed?.results?.find(result => result.name === marketplace);
      if (catalog?.success !== true) throw new Error('Copilot could not refresh the Repository Auditor marketplace.', { cause: typeof catalog?.error === 'string' ? new Error(catalog.error) : undefined });
      const check = await boundedRpc(parent.rpc.plugins.checkUpdate({ name, marketplace }), 'plugins.checkUpdate', signal);
      const latestVersion = version(check?.latestVersion);
      state = { ...state, latestVersion };
      if (check?.error || check?.notFetched || typeof check?.updateAvailable !== 'boolean' || !latestVersion) throw new Error('Copilot could not establish whether a plugin update is available.', { cause: typeof check?.error === 'string' ? new Error(check.error) : undefined });
      let warnings = [];
      if (check.updateAvailable || latestVersion !== before) {
        set('installing', `Installing Repository Auditor v${latestVersion}…`, { latestVersion });
        record('plugin.update-installing', { runningVersion, installedVersion: before, latestVersion });
        const result = await boundedRpc(parent.rpc.plugins.update({ name: `${name}@${marketplace}` }), 'plugins.update', signal);
        warnings = Array.isArray(result?.warnings) ? result.warnings.filter(w => typeof w === 'string').slice(0, 5).map(w => w.slice(0, 700)) : [];
      }
      const { version: after } = await installedPlugin(signal);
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
      controller = new AbortController();
      job = update(controller.signal).finally(() => { job = undefined; controller = undefined; });
    },
    checkPassive({ busy = false } = {}) {
      if (job || passiveJob || passiveChecked || busy) return;
      const api = parent?.rpc?.plugins;
      if (typeof api?.checkUpdate !== 'function') { passiveChecked = true; return; }
      passiveChecked = true;
      passiveJob = (async () => {
        try {
          let marketplace = name, installedVer;
          if (typeof api.list === 'function') {
            try {
              const info = await installedPlugin(undefined);
              marketplace = info.marketplace;
              installedVer = info.version;
            } catch {}
          }
          if (installedVer && installedVer !== runningVersion && state.state === 'idle') {
            set('restart-required', `v${installedVer} is installed. This page is running v${runningVersion}; start a new Copilot session to activate the update.`, { installedVersion: installedVer });
          }
          const check = await boundedRpc(api.checkUpdate({ name, marketplace }), 'plugins.checkUpdate', undefined);
          const latestVersion = version(check?.latestVersion);
          if (!check?.error && !check?.notFetched && latestVersion && latestVersion !== runningVersion && (check?.updateAvailable === true || (installedVer && latestVersion !== installedVer))) {
            state = { ...state, availableVersion: latestVersion };
          }
        } catch {}
      })().finally(() => { passiveJob = undefined; });
    },
    cancel() { controller?.abort(); },
    settled: async () => { await Promise.allSettled([job, passiveJob]); },
  };
}
