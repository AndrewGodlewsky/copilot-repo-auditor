import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { collectRepository, parseRepository } from './github.mjs';
import { auditSnapshot } from './audit.mjs';
import { listModels, prepareReview, applyReview, reviewCoverage, reviewWithCopilot } from './review.mjs';
import { demoReport } from './demo.mjs';
import { markdownReport, experimentMarkdown } from './export.mjs';
import { runExperiment } from './experiment.mjs';
import { demoExperiment } from './experiment-demo.mjs';
import { createSettingsStore } from './settings.mjs';
import { DEFAULT_PREFERENCES, preferredModels } from './preferences.mjs';
import { createDiagnostics, diagnosticError } from './diagnostics.mjs';
import { VERSION } from './releases.mjs';
import { createPluginUpdater } from './plugin-update.mjs';
import { htmlReport } from './html-report.mjs';
import { createHistoryStore } from './history.mjs';

async function body(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('Send application/json.');
  let size = 0, parts = [];
  for await (const part of req) { size += part.length; if (size > 4096) throw new Error('Request is too large.'); parts.push(part); }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
export async function startServer({ parent, demo = false, collect = collectRepository, review = reviewWithCopilot, experiment = runExperiment, settingsStore = createSettingsStore(), historyStore = createHistoryStore() } = {}) {
  const token = randomBytes(32).toString('hex'), prefix = `/${token}/`;
  let active, closed = false, settingsRevision = 0; const settingsWrites = new Set(), historyWrites = new Set();
  const saved = await settingsStore.load();
  const logs = createDiagnostics(); let run = 0;
  const pluginUpdater = createPluginUpdater(parent, { record: (event, details) => logs.record(event, details) });
  logs.record('session.started', { platform: process.platform, arch: process.arch, nodeVersion: process.versions.node }); if (saved.warning) logs.record('settings.warning');
  const state = { phase: 'idle', message: 'Ready to inspect a repository', report: demo ? demoReport() : null, experiment: null, error: '', models: [], aiAvailable: !!parent, modelError: '', demo, settings: saved.settings, settingsWarning: saved.warning, history: { state: 'idle' } };
  const assets = new Map(await Promise.all(['index.html', 'app.css', 'app.js', 'experiment.js', 'experiment.css', 'settings.js', 'settings.css', 'toolbar.js', 'toolbar.css', 'readiness.js', 'readiness.css', 'appearance.css', 'activity.js', 'theme.js', 'page-refresh.js', 'history.js', 'history.css'].map(async name => [name, await readFile(new URL(`../panel/${name}`, import.meta.url))])));
  assets.set('preferences.mjs', await readFile(new URL('./preferences.mjs', import.meta.url)));
  assets.set('releases.mjs', await readFile(new URL('./releases.mjs', import.meta.url)));
  assets.set('assessment.mjs', await readFile(new URL('./assessment.mjs', import.meta.url)));
  assets.set('repo-auditor.png', await readFile(new URL('../assets/repo-auditor.png', import.meta.url)));
  const publicState = () => ({ ...state, pluginUpdate: pluginUpdater.snapshot(), experiment: state.experiment ? { ...state.experiment, transcripts: undefined, registration: state.experiment.registration ? { ...state.experiment.registration, plan: undefined } : undefined, controls: undefined, patch: undefined, patchAvailable: state.experiment.state === 'complete' && state.experiment.patch !== null, transcriptCount: state.experiment.transcripts?.length || 0, trials: state.experiment.trials.map(({ diff, probes, ...trial }) => ({ ...trial, probesPassed: probes?.filter(p => p.passed).length, probeCount: probes?.length })) } : null });
  async function experimentJob(input, signal) {
    let stage;
    try {
      state.experiment = await experiment(parent, input, { signal, progress: message => { state.message = message; }, update: report => { state.experiment = report; if (report.stage !== stage) { stage = report.stage; logs.record('experiment.progress', { run, stage }); } } });
      state.phase = state.experiment.state === 'complete' ? 'complete' : signal.aborted ? 'cancelled' : 'error';
      state.error = state.experiment.error || ''; state.message = state.phase === 'complete' ? 'Context experiment complete' : 'Context experiment stopped; partial evidence is available';
      logs.record(state.phase === 'complete' ? 'experiment.complete' : signal.aborted ? 'run.cancelled' : 'experiment.failed', { run, stage });
    } catch (error) { state.phase = signal.aborted ? 'cancelled' : 'error'; state.error = error.message; logs.record(signal.aborted ? 'run.cancelled' : 'experiment.failed', { run, stage, code: error.code }); }
    finally { active = null; }
  }
  async function audit(input, signal) {
    let stage = 'inspection';
    try {
      const snapshot = await collect(input.url, { signal, progress: message => {
        state.message = message;
        const next = message === 'Resolving repository and default branch' ? 'resolve' : message === 'Reading the file tree at the selected commit' ? 'tree' : /^Reading evidence files \(\d+\/\d+\)$/.test(message) ? 'files' : ['Checking GitHub Actions at the same commit', 'Reading available CI job and step evidence'].includes(message) ? 'ci' : 'inspection';
        if (next !== stage) { stage = next; logs.record('audit.progress', { run, stage }); }
      } }); signal.throwIfAborted();
      state.report = auditSnapshot(snapshot);
      if (input.ai) {
        stage = 'review-preparation'; logs.record('review.started', { run, stage, model: input.model });
        state.phase = 'reviewing'; state.message = 'Copilot is reviewing the sampled evidence';
        state.report.review = { state: 'running', model: input.model };
        let attempt = 0, failure, prepared;
        const reviewStarted = performance.now();
        const sensitive = [snapshot.repository.fullName, ...snapshot.files.map(f => f.path)];
        const recordReview = metadata => {
          if (metadata.outcome === 'failed' || metadata.outcome === 'cancelled') failure = metadata;
          logs.record('review.progress', { run, model: input.model, attempt, ...metadata });
        };
        try {
          prepared = prepareReview(snapshot);
          for (attempt = 1; attempt <= 2; attempt++) {
            signal.throwIfAborted();
            failure = undefined;
            state.report.review = { ...state.report.review, state: 'running', model: input.model, attempts: attempt };
            logs.record('review.prepared', { run, stage: 'review-preparation', model: input.model, attempt, promptChars: prepared.prompt.length, schemaChars: JSON.stringify(prepared.responseSchema).length, responseFormat: 'json-schema', filesSent: prepared.files.length, scoreRequested: prepared.scoreIds.length, checklistRequested: prepared.checklistIds.length });
            stage = 'review-request';
            const requestStarted = performance.now();
            const raw = await review(parent, input.model, prepared.prompt, { signal, privateRepository: snapshot.repository.private, sourceIdentity: snapshot.authIdentity, responseSchema: prepared.responseSchema, onDiagnostic: recordReview }); signal.throwIfAborted();
            logs.record('review.response', { run, stage, model: input.model, attempt, responseChars: typeof raw === 'string' ? raw.length : 0, elapsedMs: Math.round(performance.now() - requestStarted) });
            stage = 'review-validation';
            const validationStarted = performance.now();
            const previousRejections = state.report.review.rejectedItems?.length || 0;
            try { state.report = applyReview(state.report, prepared, raw, input.model); }
            catch (error) {
              if (!['REVIEW_JSON', 'REVIEW_RESPONSE', 'REVIEW_STRUCTURE'].includes(error.code)) throw error;
              const rejected = { ...diagnosticError(error, [...sensitive, prepared.prompt]), attempt };
              logs.record('review.response-rejected', { run, stage, model: input.model, attempt, code: error.code, error: rejected });
              state.report.review = { ...state.report.review, state: 'incomplete', ...reviewCoverage(state.report), rejectedItems: [...(state.report.review.rejectedItems || []), rejected] };
              if (attempt === 2) throw error;
            }
            for (const rejection of state.report.review.rejectedItems.slice(previousRejections)) if (!['response', 'json', 'structure'].includes(rejection.validation.section)) logs.record('review.item-rejected', { run, stage, model: input.model, attempt, code: rejection.code, error: rejection });
            logs.record('review.validated', { run, stage, model: input.model, attempt, elapsedMs: Math.round(performance.now() - validationStarted), scoreReturned: state.report.review.scoreReturned, checklistReturned: state.report.review.checklistReturned, reviewState: state.report.review.state, rejectedCount: state.report.review.rejectedItems.length });
            state.report.review.attempts = attempt;
            if (state.report.review.state === 'complete') break;
            if (attempt === 1) {
              logs.record('review.followup', { run, stage, model: input.model, attempt, scoreRequested: state.report.review.missingScoreChecks.length, checklistRequested: state.report.review.missingChecklistChecks.length });
              state.message = 'Copilot is completing missing assessments; validated findings are available';
              stage = 'review-preparation';
              const missing = [...state.report.review.missingScoreChecks, ...state.report.review.missingChecklistChecks];
              const corrections = state.report.review.rejectedItems.filter(item => missing.includes(item.validation?.criterion) || item.validation?.index === undefined).map(item => ({ id: item.validation.criterion, section: item.validation.section, problem: item.message, invalidFields: item.validation.invalidFields }));
              prepared = prepareReview(snapshot, { scoreIds: state.report.review.missingScoreChecks, checklistIds: state.report.review.missingChecklistChecks, followup: true, corrections });
            } else logs.record('review.incomplete', { run, stage, model: input.model, attempt, scoreReturned: state.report.review.scoreReturned, checklistReturned: state.report.review.checklistReturned });
          }
        } catch (error) {
          const details = failure?.error || diagnosticError(error, [...sensitive, prepared?.prompt]);
          logs.record(signal.aborted ? 'run.cancelled' : 'review.failed', { run, stage: failure?.stage || stage, model: input.model, attempt, code: error?.code, elapsedMs: Math.round(performance.now() - reviewStarted), error: details });
          const knownError = ['REVIEW_CLEANUP', 'REVIEW_IDENTITY'].includes(error?.code);
          state.report.review = { ...state.report.review, state: signal.aborted ? 'cancelled' : 'failed', error: knownError ? error.message : signal.aborted ? 'AI review cancelled; file inspection and validated assessments are preserved.' : `AI review failed during ${failure?.stage || stage}${typeof error?.code === 'string' && error.code.startsWith('REVIEW_') ? ` (${error.code})` : ''}. Open Show Logs for the diagnostic details. File inspection and validated assessments are preserved.` };
          if (signal.aborted) throw error;
        }
      }
      state.phase = 'complete'; state.message = state.report.review.state === 'incomplete' ? 'Audit finished with missing AI assessments' : state.report.review.state === 'failed' ? 'Audit finished; AI review could not complete' : state.report.review.rejectedItems?.length ? 'Audit complete; invalid AI items were excluded' : 'Audit complete';
      logs.record('audit.complete', { run, elapsedMs: Date.now() - state.runStartedAt, reviewState: state.report.review.state });
    } catch (error) {
      state.phase = signal.aborted ? 'cancelled' : 'error';
      state.error = signal.aborted ? '' : error.message;
      state.message = signal.aborted ? 'Audit cancelled' : 'Inspection could not complete';
      logs.record(signal.aborted ? 'run.cancelled' : 'audit.failed', { run, stage, code: error.code });
    } finally {
      if (state.report && !state.report.demo) {
        state.history = { state: 'saving' };
        const started = performance.now();
        try {
          const saved = await historyStore.save(state.report);
          state.history = { state: 'saved', id: saved.id };
          logs.record('history.saved', { run, elapsedMs: Math.round(performance.now() - started), reviewState: state.report.review.state });
        } catch (error) {
          state.history = { state: 'failed', error: 'This report could not be saved to history. Download it now; check access to the plugin history folder and see Show Logs.' };
          logs.record('history.save-failed', { run, elapsedMs: Math.round(performance.now() - started), error: diagnosticError(error) });
        }
      }
      active = null;
    }
  }
  const server = createServer(async (req, res) => {
    const origin = `http://127.0.0.1:${server.address()?.port}`;
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'");
    function send(status, data, type = 'application/json') { if (status >= 400 && req.url?.startsWith(`${prefix}api/`)) logs.record('request.rejected', { status }); res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` }); res.end(type === 'application/json' ? JSON.stringify(data) : data); }
    if (req.headers.host !== new URL(origin).host || !req.url?.startsWith(prefix)) return send(404, { error: 'Not found' });
    const route = req.url.slice(prefix.length);
    const documentNavigation = req.method === 'GET' && ['', 'index.html'].includes(route) && (!req.headers['sec-fetch-mode'] || req.headers['sec-fetch-mode'] === 'navigate');
    if (!documentNavigation && (req.headers.origin && req.headers.origin !== origin || req.headers['sec-fetch-site'] === 'cross-site')) return send(403, { error: 'Cross-origin requests are not allowed.' });
    try {
      if (req.method === 'GET' && ['', 'index.html'].includes(route)) logs.record('page.loaded');
      if (req.method === 'GET' && (route === '' || assets.has(route))) { const file = route || 'index.html'; return send(200, assets.get(file), file.endsWith('.png') ? 'image/png' : file.endsWith('.css') ? 'text/css' : /\.m?js$/.test(file) ? 'text/javascript' : 'text/html'); }
      if (req.method === 'GET' && route === 'api/state') return send(200, publicState());
      if (req.method === 'GET' && route === 'api/history') {
        try { return send(200, await historyStore.list()); }
        catch (error) { logs.record('history.list-failed', { error: diagnosticError(error) }); return send(500, { error: 'Saved history could not be read. Check access to the plugin history folder and try again.' }); }
      }
      const historyDownload = /^api\/history\/([a-f0-9-]{36})\.html$/.exec(route);
      if (req.method === 'GET' && historyDownload) {
        try {
          const saved = await historyStore.read(historyDownload[1]);
          res.setHeader('Content-Disposition', `attachment; filename="repo-audit-${saved.metadata.id}.html"`);
          res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
          return send(200, saved.html, 'text/html');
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
      if (req.method === 'GET' && ['api/experiment.json', 'api/experiment.md', 'api/experiment.patch'].includes(route)) {
        const report = state.experiment;
        if (!report) return send(404, { error: 'Run a context experiment first.' });
        const format = route.split('.').at(-1);
        if (format === 'patch' && (report.state !== 'complete' || report.patch === null)) return send(409, { error: 'No validated proposed patch is available.' });
        res.setHeader('Content-Disposition', `attachment; filename="context-experiment.${format}"`);
        return send(200, format === 'json' ? report : format === 'md' ? experimentMarkdown(report) : report.patch, format === 'json' ? 'application/json' : format === 'md' ? 'text/markdown' : 'text/plain');
      }
      if (req.method === 'GET' && ['api/export.json', 'api/export.md', 'api/export.html'].includes(route)) {
        if (!state.report) return send(404, { error: 'Run an audit first.' });
        const format = route.split('.').at(-1); res.setHeader('Content-Disposition', `attachment; filename="repo-audit.${format}"`);
        if (format === 'html') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
        return send(200, format === 'json' ? state.report : format === 'html' ? htmlReport(state.report) : markdownReport(state.report), format === 'json' ? 'application/json' : format === 'html' ? 'text/html' : 'text/markdown');
      }
      if (req.method !== 'POST') return send(404, { error: 'Not found' });
      const input = await body(req);
      if (route === 'api/logs/clear') { logs.clear(); return send(200, { ok: true }); }
      if (route === 'api/client-error') { logs.record('client.failed'); return send(200, { ok: true }); }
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
      if (route === 'api/demo') { Object.assign(state, { report: demoReport(), phase: 'complete', demo: true, error: '', message: 'Synthetic demo loaded', history: { state: 'idle' } }); logs.record('demo.loaded'); return send(200, publicState()); }
      if (route === 'api/experiment-demo') { Object.assign(state, { experiment: demoExperiment(), phase: 'complete', error: '', message: 'Synthetic experiment loaded' }); logs.record('demo.loaded'); return send(200, publicState()); }
      if (route === 'api/experiment') {
        const defaults = preferredModels(state.settings, state.models);
        input.model ??= defaults.actor; input.judgeModel ??= state.settings.judgeModel || state.models.find(m => m.id !== input.model)?.id || ''; input.image ??= state.settings.dockerImage;
        parseRepository(input.url);
        if (!parent || input.model === input.judgeModel || ![input.model, input.judgeModel].every(id => state.models.some(m => m.id === id))) return send(400, { error: 'Select two different available Copilot models for the actor and judge.' });
        if (input.execute !== true) return send(400, { error: 'Use the separate experiment action to execute repository commands in Docker.' });
        if (typeof input.image !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._/@:-]{0,200}$/.test(input.image)) return send(400, { error: 'Enter a local Docker image name.' });
        if (closed) return send(503, { error: 'Canvas is closing.' });
        Object.assign(state, { experiment: null, phase: 'experimenting', runStartedAt: Date.now(), runIncludesAI: true, error: '', message: 'Starting isolated context experiment' });
        logs.record('experiment.started', { run: ++run });
        const controller = new AbortController(); active = { controller };
        active.promise = experimentJob(input, controller.signal); return send(202, { ok: true });
      }
      if (route === 'api/audit') {
        input.ai ??= state.settings.includeCopilot && !!parent;
        input.model ??= preferredModels(state.settings, state.models).audit;
        parseRepository(input.url);
        if (input.ai && (!parent || !state.models.some(m => m.id === input.model))) return send(400, { error: 'Select an available Copilot model, or turn off AI review.' });
        if (closed) return send(503, { error: 'Canvas is closing.' });
        Object.assign(state, { report: null, phase: 'inspecting', runStartedAt: Date.now(), runIncludesAI: !!input.ai, error: '', message: 'Starting inspection', demo: false, history: { state: 'idle' } });
        logs.record('audit.started', { run: ++run, stage: 'inspection' });
        const controller = new AbortController(); active = { controller };
        active.promise = audit(input, controller.signal);
        return send(202, { ok: true });
      }
      return send(404, { error: 'Not found' });
    } catch (error) { return send(400, { error: error instanceof SyntaxError ? 'Invalid JSON request.' : error.message }); }
  });
  server.requestTimeout = 15000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { url: `http://127.0.0.1:${server.address().port}${prefix}`, close: async () => {
    closed = true; const job = active; job?.controller.abort(); server.closeAllConnections();
    await Promise.all([job?.promise, pluginUpdater.settled(), ...settingsWrites, ...historyWrites, new Promise(resolve => server.close(resolve))]);
  } };
}
