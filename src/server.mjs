import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { collectRepository, parseRepository } from './github.mjs';
import { isLocalRepositoryTarget, collectLocalRepository } from './local-collector.mjs';
import { auditSnapshot } from './audit.mjs';
import { listModels, prepareReview, applyReview, reviewCoverage, reviewWithCopilot, withVerifiedReviewSession } from './review.mjs';
import { demoReport } from './demo.mjs';
import { markdownReport, sarifReport, exportFilename } from './export.mjs';
import { createSettingsStore } from './settings.mjs';
import { DEFAULT_PREFERENCES, INSPECTION_DEPTHS, preferredModels } from './preferences.mjs';
import { createDiagnostics, diagnosticError } from './diagnostics.mjs';
import { VERSION } from './releases.mjs';
import { createPluginUpdater } from './plugin-update.mjs';
import { htmlReport } from './html-report.mjs';
import { createHistoryStore } from './history.mjs';
import { reviewIssueSummary } from './assessment.mjs';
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
  const assets = new Map(await Promise.all(['index.html', 'app.css', 'app.js', 'settings.js', 'settings.css', 'toolbar.js', 'toolbar.css', 'results.js', 'results.css', 'appearance.css', 'activity.js', 'theme.js', 'page-refresh.js', 'history.js', 'history.css'].map(async name => [name, await readFile(new URL(`../panel/${name}`, import.meta.url))])));
  assets.set('preferences.mjs', await readFile(new URL('./preferences.mjs', import.meta.url)));
  assets.set('releases.mjs', await readFile(new URL('./releases.mjs', import.meta.url)));
  assets.set('assessment.mjs', await readFile(new URL('./assessment.mjs', import.meta.url)));
  assets.set('report-view.mjs', await readFile(new URL('./report-view.mjs', import.meta.url)));
  assets.set('repo-auditor.png', await readFile(new URL('../assets/repo-auditor.png', import.meta.url)));
  const setReport = next => { state.report = next; reportRevision++; };
  const setReview = next => { if (state.report) { state.report.review = next; reportRevision++; } };
  const publicState = (omitReport = false) => omitReport ? { ...state, report: undefined, reportRevision, reportUnchanged: true, pluginUpdate: pluginUpdater.snapshot() } : { ...state, reportRevision, reportUnchanged: false, pluginUpdate: pluginUpdater.snapshot() };
  async function audit(input, signal) {
    let stage = 'inspection';
    try {
      const useLocal = collect === collectRepository && isLocalRepositoryTarget(input.url);
      const collectFn = useLocal ? collectLocalRepository : collect;
      const snapshot = await collectFn(input.url, { signal, depth: input.depth, cache: snapshotCache, allowedHosts: state.settings.allowedGitHubHosts, progress: message => {
        state.message = message;
        const next = message.startsWith('Resolving ') ? 'resolve' : message === 'Reading the file tree at the selected commit' || message === 'Listing local repository files' ? 'tree' : /^Reading (?:evidence|local) files \(\d+\/\d+\)$/.test(message) ? 'files' : ['Checking GitHub Actions at the same commit', 'Reading available CI job and step evidence'].includes(message) ? 'ci' : 'inspection';
        if (next !== stage) { stage = next; logs.record('audit.progress', { run, stage }); }
      } }); signal.throwIfAborted();
      setReport(auditSnapshot(snapshot));
      if (snapshot.identityCheck) logs.record('audit.identity', { run, stage: 'inspection', identity: snapshot.identityCheck });
      logs.record('audit.coverage', { run, inspectionDepth: input.depth, filesRead: snapshot.files.length, filesSelected: snapshot.coverage.selected, filesEligible: snapshot.coverage.eligibleFiles, filesOmitted: snapshot.coverage.notSelected, filesUnreadable: snapshot.coverage.skipped.length, treeComplete: snapshot.coverage.treeComplete });
      if (input.ai) {
        stage = 'review-preparation'; logs.record('review.started', { run, stage, model: input.model });
        state.phase = 'reviewing'; state.message = 'Copilot is reviewing the sampled evidence';
        setReview({ state: 'running', model: input.model });
        let attempt = 0, failure, prepared;
        const reviewStarted = performance.now();
        const [repoOwner, repoName] = snapshot.repository.fullName.split('/');
        const sensitive = [snapshot.repository.fullName, repoOwner, repoName, ...snapshot.files.map(f => f.path)];
        const recordReview = metadata => {
          if ((metadata.outcome === 'failed' || metadata.outcome === 'cancelled') && !failure) failure = metadata;
          logs.record('review.progress', { run, model: input.model, attempt, ...metadata });
        };
        try {
          prepared = prepareReview(snapshot, { includeChecklist: !!input.extendedChecklist });
          state.report.review.checklistIds = prepared.checklistIds;
          const runAttempts = async invokeTurn => {
            for (attempt = 1; attempt <= 2; attempt++) {
              signal.throwIfAborted();
              failure = undefined;
              setReview({ ...state.report.review, state: 'running', model: input.model, attempts: attempt });
              logs.record('review.prepared', { run, stage: 'review-preparation', model: input.model, attempt, promptChars: prepared.prompt.length, schemaChars: JSON.stringify(prepared.responseSchema).length, responseFormat: 'json-schema', filesSent: prepared.files.length, scoreRequested: prepared.scoreIds.length, checklistRequested: prepared.checklistIds.length, riskRequested: prepared.riskIds.length });
              stage = 'review-request';
              const requestStarted = performance.now();
              const raw = await invokeTurn(prepared); signal.throwIfAborted();
              logs.record('review.response', { run, stage, model: input.model, attempt, responseChars: typeof raw === 'string' ? raw.length : 0, elapsedMs: Math.round(performance.now() - requestStarted) });
              stage = 'review-validation';
              const validationStarted = performance.now();
              const previousRejections = state.report.review.rejectedItems?.length || 0;
              try { setReport(applyReview(state.report, prepared, raw, input.model)); }
              catch (error) {
                if (!['REVIEW_JSON', 'REVIEW_RESPONSE', 'REVIEW_STRUCTURE'].includes(error.code)) throw error;
                const rejected = { ...diagnosticError(error, [...sensitive, prepared.prompt]), attempt };
                logs.record('review.response-rejected', { run, stage, model: input.model, attempt, code: error.code, error: rejected });
                setReview({ ...state.report.review, state: 'incomplete', ...reviewCoverage(state.report, state.report.review.checklistIds || prepared.checklistIds), rejectedItems: [...(state.report.review.rejectedItems || []), rejected] });
                if (attempt === 2) throw error;
              }
              for (const rejection of state.report.review.rejectedItems.slice(previousRejections)) if (!['response', 'json', 'structure'].includes(rejection.validation?.section)) logs.record('review.item-rejected', { run, stage, model: input.model, attempt, code: rejection.code, error: rejection });
              const issues = reviewIssueSummary(state.report);
              logs.record('review.validated', { run, stage, model: input.model, attempt, elapsedMs: Math.round(performance.now() - validationStarted), scoreReturned: state.report.review.scoreReturned, checklistReturned: state.report.review.checklistReturned, riskReturned: state.report.review.riskReturned, reviewState: state.report.review.state, rejectedCount: issues.rejectedCount, newRejectedCount: issues.rejectedCount - previousRejections, recoveredCount: issues.recoveredCount, unresolvedCount: issues.unresolvedCount });
              state.report.review.attempts = attempt;
              if (state.report.review.state === 'complete') break;
              if (attempt === 1) {
                logs.record('review.followup', { run, stage, model: input.model, attempt, scoreRequested: state.report.review.missingScoreChecks.length, checklistRequested: state.report.review.missingChecklistChecks.length, riskRequested: state.report.review.missingRiskChecks.length });
                state.message = 'Copilot is completing missing assessments; validated findings are available';
                stage = 'review-preparation';
                const missing = [...state.report.review.missingScoreChecks, ...state.report.review.missingChecklistChecks, ...state.report.review.missingRiskChecks];
                const corrections = state.report.review.rejectedItems.filter(item => missing.includes(item.validation?.criterion) || item.validation?.index === undefined).map(item => ({ id: item.validation?.criterion, section: item.validation?.section, problem: item.message, invalidFields: item.validation?.invalidFields }));
                prepared = prepareReview(snapshot, { scoreIds: state.report.review.missingScoreChecks, checklistIds: state.report.review.missingChecklistChecks, riskIds: state.report.review.missingRiskChecks, followup: true, corrections, previousReport: state.report });
              } else logs.record('review.incomplete', { run, stage, model: input.model, attempt, scoreReturned: state.report.review.scoreReturned, checklistReturned: state.report.review.checklistReturned, riskReturned: state.report.review.riskReturned });
            }
          };
          if (review === reviewWithCopilot) {
            await withVerifiedReviewSession(parent, input.model, { signal, privateRepository: snapshot.repository.private, sourceIdentity: snapshot.authIdentity, sensitive, onDiagnostic: recordReview, onProgress: message => { state.message = message; } }, async handle => {
              await runAttempts(current => handle.sendTurn(current.prompt, { responseSchema: current.responseSchema }));
            });
          } else {
            await runAttempts(current => review(parent, input.model, current.prompt, { signal, privateRepository: snapshot.repository.private, sourceIdentity: snapshot.authIdentity, responseSchema: current.responseSchema, onDiagnostic: recordReview }));
          }
        } catch (error) {
          const details = failure?.error || diagnosticError(error, [...sensitive, prepared?.prompt]);
          logs.record(signal.aborted ? 'run.cancelled' : 'review.failed', { run, stage: failure?.stage || stage, model: input.model, attempt, code: error?.code, elapsedMs: Math.round(performance.now() - reviewStarted), error: details });
          const knownError = ['REVIEW_CLEANUP', 'REVIEW_IDENTITY'].includes(error?.code);
          setReview({ ...state.report.review, state: signal.aborted ? 'cancelled' : 'failed', error: knownError ? error.message : signal.aborted ? 'AI review cancelled; file inspection and validated assessments are preserved.' : `AI review failed during ${failure?.stage || stage}${typeof error?.code === 'string' && error.code.startsWith('REVIEW_') ? ` (${error.code})` : ''}. Open Show Logs for the diagnostic details. File inspection and validated assessments are preserved.` });
          if (signal.aborted) throw error;
        }
      }
      const issues = reviewIssueSummary(state.report);
      state.phase = 'complete'; state.message = state.report.review.state === 'incomplete' ? 'Audit finished with missing AI assessments' : state.report.review.state === 'failed' ? 'Audit finished; AI review could not complete' : issues.unresolvedCount ? 'Audit complete; invalid AI items were excluded' : issues.recoveredCount ? 'Audit complete; AI answers recovered' : 'Audit complete';
      logs.record('audit.score', { run, basePoints: state.report.score.baseEarned, deductionTotal: state.report.score.deductionTotal, ceiling: state.report.score.ceiling, ceilingReduction: state.report.score.ceilingReduction, finalScore: state.report.score.value, riskUnknownCount: state.report.score.riskUnknownCount });
      for (const deduction of state.report.score.deductions) logs.record('audit.deduction', { run, criterion: deduction.causes[0], points: deduction.amount, offset: deduction.offset, attribution: deduction.attribution });
      for (const limit of state.report.score.limits) logs.record('audit.score-limit', { run, criterion: limit.id, ceiling: limit.maximum });
      logs.record('audit.complete', { run, elapsedMs: Date.now() - state.runStartedAt, reviewState: state.report.review.state, unknownPoints: state.report.score.unknownPoints });
      for (const risk of state.report.score.riskChecks.filter(r => r.status === 'unknown' || r.status === 'observed' && r.attribution === 'unclear')) logs.record('audit.risk-unassessed', { run, criterion: risk.id, assessmentSource: risk.reviewed ? 'ai-insufficient-evidence' : 'ai-answer-missing' });
      for (const check of state.report.score.checks.filter(c => c.status === 'unknown')) logs.record('audit.unassessed', { run, criterion: check.id, points: check.weight, assessmentSource: check.review ? check.reviewed ? 'ai-insufficient-evidence' : 'ai-answer-missing' : 'file-inspection' });
    } catch (error) {
      state.phase = signal.aborted ? 'cancelled' : 'error';
      state.error = signal.aborted ? '' : error.message;
      state.message = signal.aborted ? 'Audit cancelled' : 'Inspection could not complete';
      logs.record(signal.aborted ? 'run.cancelled' : 'audit.failed', { run, stage, code: error.code });
    } finally {
      if (state.report && !state.report.demo) {
        if (state.report.repository.private && state.settings.savePrivateHistory === false) {
          state.history = { state: 'skipped', message: 'Not saved to History (private-repo auto-save is off in Settings).' };
        } else {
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
      }
      active = null;
    }
  }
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
