import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { collectRepository, parseRepository } from './github.mjs';
import { isLocalRepositoryTarget } from './local-collector.mjs';
import { listModels, reviewWithCopilot } from './review.mjs';
import { createAuditRunner } from './audit-runner.mjs';
import { demoReport } from './demo.mjs';
import { markdownReport, sarifReport, exportFilename } from './export.mjs';
import { createSettingsStore } from './settings.mjs';
import { DEFAULT_PREFERENCES, INSPECTION_DEPTHS, preferredModels } from './preferences.mjs';
import { createDiagnostics, diagnosticError } from './diagnostics.mjs';
import { VERSION } from './releases.mjs';
import { createPluginUpdater } from './plugin-update.mjs';
import { htmlReport } from './html-report.mjs';
import { createHistoryStore } from './history.mjs';
import { reportSummaryForChat } from './report-view.mjs';

async function body(req) {
  const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (mime !== 'application/json') throw Object.assign(new Error('Send application/json.'), { httpStatus: 415 });
  let size = 0, parts = [];
  for await (const part of req) { size += part.length; if (size > 4096) throw Object.assign(new Error('Request is too large.'), { httpStatus: 413 }); parts.push(part); }
  const parsed = JSON.parse(Buffer.concat(parts).toString('utf8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Object.assign(new Error('Send a JSON object.'), { httpStatus: 400 });
  return parsed;
}
export async function startServer({ parent, demo = false, collect = collectRepository, review = reviewWithCopilot, settingsStore = createSettingsStore(), historyStore = createHistoryStore() } = {}) {
  const token = randomBytes(32).toString('hex'), prefix = `/${token}/`;
  let active, closed = false, settingsRevision = 0, reportRevision = 0; const settingsWrites = new Set(), historyWrites = new Set(), clientErrorTimes = [], snapshotCache = new Map();
  const saved = await settingsStore.load();
  const logs = createDiagnostics(); let run = 0;
  const pluginUpdater = createPluginUpdater(parent, { record: (event, details) => logs.record(event, details) });
  logs.record('session.started', { platform: process.platform, arch: process.arch, nodeVersion: process.versions.node }); if (saved.warning) logs.record('settings.warning');
  const state = { phase: 'idle', message: 'Ready to inspect a repository', report: demo ? demoReport() : null, error: '', models: [], aiAvailable: !!parent, modelError: '', demo, settings: saved.settings, settingsWarning: saved.warning, history: { state: 'idle' }, prefill: null };
  const assets = new Map(await Promise.all(['index.html', 'dom.js', 'app.css', 'app.js', 'settings.js', 'settings.css', 'toolbar.js', 'toolbar.css', 'results.js', 'results.css', 'appearance.css', 'activity.js', 'theme.js', 'page-refresh.js', 'history.js', 'history.css'].map(async name => [name, await readFile(new URL(`../panel/${name}`, import.meta.url))])));
  for (const shared of ['shared-html.mjs', 'preferences.mjs', 'releases.mjs', 'assessment.mjs', 'report-view.mjs']) {
    assets.set(shared, await readFile(new URL(`./${shared}`, import.meta.url)));
  }
  assets.set('repo-auditor.png', await readFile(new URL('../assets/repo-auditor.png', import.meta.url)));
  const setReport = next => { state.report = next; reportRevision++; };
  const setReview = next => { if (state.report) { state.report.review = next; reportRevision++; } };
  const publicState = (omitReport = false) => omitReport ? { ...state, report: undefined, reportRevision, reportUnchanged: true, pluginUpdate: pluginUpdater.snapshot() } : { ...state, reportRevision, reportUnchanged: false, pluginUpdate: pluginUpdater.snapshot() };
  const audit = createAuditRunner({ state, logs, parent, collect, review, historyStore, snapshotCache, setReport, setReview, getRun: () => run, onFinish: () => { active = null; } });
  const server = createServer(async (req, res) => {
    const origin = `http://127.0.0.1:${server.address()?.port}`;
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'");
    function send(status, data, type = 'application/json') {
      if (status >= 400 && req.url?.startsWith(`${prefix}api/`)) logs.record('request.rejected', { status });
      const contentType = type.startsWith('image/') || type === 'application/octet-stream' ? type : `${type}; charset=utf-8`;
      res.writeHead(status, { 'Content-Type': contentType });
      res.end(type === 'application/json' || type === 'application/sarif+json' ? JSON.stringify(data) : data);
    }
    if (req.headers.host !== new URL(origin).host || !req.url?.startsWith(prefix)) return send(404, { error: 'Not found' });
    const rawRoute = req.url.slice(prefix.length);
    const queryIdx = rawRoute.indexOf('?');
    const route = queryIdx >= 0 ? rawRoute.slice(0, queryIdx) : rawRoute;
    const query = queryIdx >= 0 ? new URLSearchParams(rawRoute.slice(queryIdx + 1)) : null;
    const documentNavigation = req.method === 'GET' && ['', 'index.html'].includes(route) && (!req.headers['sec-fetch-mode'] || req.headers['sec-fetch-mode'] === 'navigate');
    if (!documentNavigation && (req.headers.origin && req.headers.origin !== origin || req.headers['sec-fetch-site'] === 'cross-site')) return send(403, { error: 'Cross-origin requests are not allowed.' });
    try {
      if (req.method === 'GET' && ['', 'index.html'].includes(route)) {
        logs.record('page.loaded');
        pluginUpdater.checkPassive({ busy: !!active });
        const attrs = [
          state.settings.theme && state.settings.theme !== 'system' ? `data-theme="${state.settings.theme}"` : '',
          state.settings.textSize ? `data-text-size="${state.settings.textSize}"` : '',
          `data-reduce-motion="${String(!!state.settings.reduceMotion)}"`,
        ].filter(Boolean).join(' ');
        const html = assets.get('index.html').toString('utf8').replace('<html lang="en">', `<html lang="en" ${attrs}>`);
        return send(200, html, 'text/html');
      }
      if (req.method === 'GET' && assets.has(route)) { const file = route; return send(200, assets.get(file), file.endsWith('.png') ? 'image/png' : file.endsWith('.css') ? 'text/css' : /\.m?js$/.test(file) ? 'text/javascript' : 'text/html'); }
      if (req.method === 'GET' && route === 'api/state') {
        const since = query?.has('reportRevision') ? Number(query.get('reportRevision')) : NaN;
        return send(200, publicState(Number.isInteger(since) && since === reportRevision));
      }
      if (req.method === 'GET' && route === 'api/history') {
        try { return send(200, await historyStore.list()); }
        catch (error) { logs.record('history.list-failed', { error: diagnosticError(error) }); return send(500, { error: 'Saved history could not be read. Check access to the plugin history folder and try again.' }); }
      }
      const historyDownload = /^api\/history\/([a-f0-9-]{36})\.(html|json|md)$/.exec(route);
      if (req.method === 'GET' && historyDownload) {
        try {
          const [, id, format] = historyDownload;
          if (format === 'html') {
            const saved = await historyStore.read(id);
            res.setHeader('Content-Disposition', `attachment; filename="repo-audit-${saved.metadata.id}.html"`);
            res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
            return send(200, saved.html, 'text/html');
          }
          const saved = await historyStore.readReport(id);
          if (format === 'json') {
            if (!query?.has('view')) res.setHeader('Content-Disposition', `attachment; filename="${exportFilename(saved.report, 'json')}"`);
            return send(200, saved.report, 'application/json');
          }
          res.setHeader('Content-Disposition', `attachment; filename="${exportFilename(saved.report, 'md')}"`);
          return send(200, markdownReport(saved.report), 'text/markdown');
        } catch (error) { logs.record('history.read-failed', { error: diagnosticError(error) }); return send(error.code === 'ENOENT' ? 404 : 400, { error: 'Saved report could not be loaded. Refresh history or run another audit.' }); }
      }
      if (req.method === 'GET' && ['api/logs', 'api/logs.json'].includes(route)) {
        if (route.endsWith('.json')) res.setHeader('Content-Disposition', 'attachment; filename="repository-auditor-logs.json"');
        return send(200, { version: VERSION, ...logs.snapshot() });
      }
      if (req.method === 'GET' && route === 'api/settings') {
        const revision = settingsRevision, saved = await settingsStore.load();
        if (revision === settingsRevision) { state.settings = saved.settings; state.settingsWarning = saved.warning; }
        return send(200, { settings: state.settings, warning: state.settingsWarning, defaults: DEFAULT_PREFERENCES });
      }
      if (req.method === 'GET' && route === 'api/models') {
        try { state.models = await Promise.race([listModels(parent), new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('Timed out')), 15000); timer.unref(); })]); state.modelError = ''; logs.record('models.loaded', { modelCount: state.models.length }); }
        catch (error) { state.models = []; state.modelError = 'Copilot models could not be loaded. Check sign-in and reopen the canvas, or use file inspection only.'; logs.record('models.failed', { error: diagnosticError(error) }); }
        return send(200, { models: state.models, error: state.modelError });
      }
      if (req.method === 'GET' && ['api/export.json', 'api/export.md', 'api/export.html', 'api/export.sarif'].includes(route)) {
        if (!state.report) return send(404, { error: 'Run an audit first.' });
        const format = route.split('.').at(-1);
        res.setHeader('Content-Disposition', `attachment; filename="${exportFilename(state.report, format)}"`);
        if (format === 'html') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
        if (format === 'sarif') return send(200, sarifReport(state.report), 'application/sarif+json');
        return send(200, format === 'json' ? state.report : format === 'html' ? htmlReport(state.report) : markdownReport(state.report), format === 'json' ? 'application/json' : format === 'html' ? 'text/html' : 'text/markdown');
      }
      if (req.method !== 'POST') return send(404, { error: 'Not found' });
      const input = await body(req);
      if (route === 'api/logs/clear') { logs.clear(); return send(200, { ok: true }); }
      if (route === 'api/client-error') {
        const now = Date.now();
        while (clientErrorTimes.length && now - clientErrorTimes[0] > 60000) clientErrorTimes.shift();
        if (clientErrorTimes.length < 20) { clientErrorTimes.push(now); logs.record('client.failed'); }
        return send(200, { ok: true });
      }
      if (route === 'api/history/clear') {
        if (closed) return send(503, { error: 'Canvas is closing.' });
        const write = historyStore.clear(); historyWrites.add(write);
        try {
          const removed = await write;
          if (state.history.state === 'saved') state.history = { state: 'removed', id: state.history.id };
          logs.record('history.removed'); return send(200, { ok: true, removed });
        } catch (error) { logs.record('history.remove-failed', { error: diagnosticError(error) }); return send(500, { error: 'Saved history could not be cleared.' }); }
        finally { historyWrites.delete(write); }
      }
      if (route === 'api/history/remove') {
        if (closed) return send(503, { error: 'Canvas is closing.' });
        const write = historyStore.remove(input.id); historyWrites.add(write);
        try {
          await write;
          if (state.history.id === input.id) state.history = { state: 'removed', id: input.id };
          logs.record('history.removed'); return send(200, { ok: true });
        } catch (error) { logs.record('history.remove-failed', { error: diagnosticError(error) }); return send(400, { error: 'Saved report could not be removed. Refresh history and try again.' }); }
        finally { historyWrites.delete(write); }
      }
      if (route === 'api/settings') {
        if (closed) return send(503, { error: 'Canvas is closing.' });
        const write = settingsStore.save(input); settingsRevision++; settingsWrites.add(write);
        try { state.settings = await write; state.settingsWarning = ''; logs.record('settings.saved'); return send(200, { settings: state.settings }); }
        finally { settingsRevision++; settingsWrites.delete(write); }
      }
      if (route === 'api/cancel') { if (active) { state.message = 'Stopping active work and cleaning up'; logs.record('run.cancel-requested', { run }); } active?.controller.abort(); return send(200, { ok: true }); }
      if (route === 'api/plugin-refresh') {
        if (closed) return send(503, { error: 'Canvas is closing.' });
        pluginUpdater.start({ busy: !!active });
        return send(202, { ok: true });
      }
      if (pluginUpdater.busy) return send(409, { error: 'A plugin update is in progress. Wait for it to finish before starting an audit.' });
      if (active) return send(409, { error: 'An audit is already running. Cancel it or wait for completion.' });
      if (route === 'api/demo') { Object.assign(state, { report: demoReport(), phase: 'complete', demo: true, error: '', message: 'Synthetic demo loaded', history: { state: 'idle' } }); reportRevision++; logs.record('demo.loaded'); return send(200, publicState()); }
      if (route === 'api/audit') {
        input.ai ??= state.settings.includeCopilot && !!parent;
        input.depth ??= state.settings.inspectionDepth;
        if (!Object.hasOwn(INSPECTION_DEPTHS, input.depth)) return send(400, { error: 'Choose Standard or Deep file inspection.' });
        input.model ??= preferredModels(state.settings, state.models).audit;
        if (!isLocalRepositoryTarget(input.url)) parseRepository(input.url, { allowedHosts: state.settings.allowedGitHubHosts });
        if (input.ai && (!parent || !state.models.some(m => m.id === input.model))) return send(400, { error: 'Select an available Copilot model, or turn off AI review.' });
        if (closed) return send(503, { error: 'Canvas is closing.' });
        Object.assign(state, { phase: 'inspecting', runStartedAt: Date.now(), runIncludesAI: !!input.ai, error: '', message: 'Starting inspection', demo: false, history: { state: 'idle' } });
        logs.record('audit.started', { run: ++run, stage: 'inspection' });
        const controller = new AbortController(); active = { controller };
        active.promise = audit(input, controller.signal);
        return send(202, { ok: true });
      }
      return send(404, { error: 'Not found' });
    } catch (error) {
      const status = Number.isInteger(error?.httpStatus) ? error.httpStatus : 400;
      const message = error instanceof SyntaxError ? 'Invalid JSON request.' : error instanceof TypeError ? 'Invalid request.' : error?.message || 'Invalid request.';
      return send(status, { error: message });
    }
  });
  server.requestTimeout = 15000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  let prefillRev = 0;
  return { url: `http://127.0.0.1:${server.address().port}${prefix}`,
    prefill(options = {}) {
      if (!options || typeof options !== 'object') return;
      const next = {};
      if (typeof options.url === 'string' && options.url.trim()) next.url = options.url.trim();
      if (options.depth && Object.hasOwn(INSPECTION_DEPTHS, options.depth)) next.depth = options.depth;
      if (typeof options.includeCopilot === 'boolean') next.includeCopilot = options.includeCopilot;
      if (Object.keys(next).length) state.prefill = { ...next, rev: ++prefillRev };
    },
    async getReportSummary() {
      if (state.report) return reportSummaryForChat(state.report);
      try {
        const listed = await historyStore.list();
        const latest = listed.entries[0];
        if (!latest) return null;
        return { fromHistory: true, repository: latest.repository, capturedAt: latest.scannedAt, rubricVersion: latest.rubricVersion || '', score: latest.score, band: latest.band, provisional: latest.provisional, reviewState: latest.reviewState };
      } catch { return null; }
    },
    close: async () => {
    closed = true; snapshotCache.clear(); const job = active; job?.controller.abort(); server.closeAllConnections();
    await Promise.allSettled([job?.promise, pluginUpdater.settled(), ...settingsWrites, ...historyWrites, new Promise(resolve => server.close(resolve))]);
  } };
}
