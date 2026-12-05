import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { collectRepository, parseRepository } from './github.mjs';
import { auditSnapshot } from './audit.mjs';
import { listModels, prepareReview, applyReview, reviewWithCopilot } from './review.mjs';
import { demoReport } from './demo.mjs';
import { markdownReport } from './export.mjs';

async function body(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('Send application/json.');
  let size = 0, parts = [];
  for await (const part of req) { size += part.length; if (size > 4096) throw new Error('Request is too large.'); parts.push(part); }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
export async function startServer({ parent, demo = false, collect = collectRepository, review = reviewWithCopilot } = {}) {
  const token = randomBytes(32).toString('hex'), prefix = `/${token}/`;
  let active, closed = false;
  const state = { phase: 'idle', message: 'Ready to inspect a repository', report: demo ? demoReport() : null, error: '', models: [], aiAvailable: !!parent, modelError: '', demo };
  const assets = new Map(await Promise.all(['index.html', 'app.css', 'app.js'].map(async name => [name, await readFile(new URL(`../panel/${name}`, import.meta.url))])));
  const publicState = () => ({ ...state });
  async function audit(input, signal) {
    try {
      const snapshot = await collect(input.url, { signal, progress: message => { state.message = message; } }); signal.throwIfAborted();
      state.report = auditSnapshot(snapshot);
      if (input.ai) {
        state.phase = 'reviewing'; state.message = 'Copilot is reviewing the sampled evidence';
        state.report.review = { state: 'running', model: input.model };
        try {
          const prepared = prepareReview(snapshot);
          const raw = await review(parent, input.model, prepared.prompt, { signal, privateRepository: snapshot.repository.private, sourceIdentity: snapshot.authIdentity }); signal.throwIfAborted();
          state.report = applyReview(state.report, prepared, raw, input.model);
        } catch (error) {
          const knownError = ['REVIEW_CLEANUP', 'REVIEW_IDENTITY'].includes(error.code);
          state.report.review = { state: signal.aborted ? 'cancelled' : 'failed', error: knownError ? error.message : signal.aborted ? 'AI review cancelled; file inspection is preserved.' : 'AI review could not complete. Check Copilot sign-in, the selected model, and SDK compatibility. File inspection is preserved.' };
          if (signal.aborted) throw error;
        }
      }
      state.phase = 'complete'; state.message = 'Audit complete';
    } catch (error) {
      state.phase = signal.aborted ? 'cancelled' : 'error';
      state.error = signal.aborted ? '' : error.message;
      state.message = signal.aborted ? 'Audit cancelled' : 'Inspection could not complete';
    } finally { active = null; }
  }
  const server = createServer(async (req, res) => {
    const origin = `http://127.0.0.1:${server.address()?.port}`;
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'");
    function send(status, data, type = 'application/json') { res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` }); res.end(type === 'application/json' ? JSON.stringify(data) : data); }
    if (req.headers.host !== new URL(origin).host || !req.url?.startsWith(prefix)) return send(404, { error: 'Not found' });
    const route = req.url.slice(prefix.length);
    const documentNavigation = req.method === 'GET' && ['', 'index.html'].includes(route) && (!req.headers['sec-fetch-mode'] || req.headers['sec-fetch-mode'] === 'navigate');
    if (!documentNavigation && (req.headers.origin && req.headers.origin !== origin || req.headers['sec-fetch-site'] === 'cross-site')) return send(403, { error: 'Cross-origin requests are not allowed.' });
    try {
      if (req.method === 'GET' && ['', 'index.html', 'app.css', 'app.js'].includes(route)) { const file = route || 'index.html'; return send(200, assets.get(file), file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'text/html'); }
      if (req.method === 'GET' && route === 'api/state') return send(200, publicState());
      if (req.method === 'GET' && route === 'api/models') {
        try { state.models = await Promise.race([listModels(parent), new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('Timed out')), 15000); timer.unref(); })]); state.modelError = ''; }
        catch { state.modelError = 'Copilot models could not be loaded. Check sign-in and reopen the canvas, or use file inspection only.'; }
        return send(200, { models: state.models, error: state.modelError });
      }
      if (req.method === 'GET' && ['api/export.json', 'api/export.md'].includes(route)) {
        if (!state.report) return send(404, { error: 'Run an audit first.' });
        const json = route.endsWith('.json'); res.setHeader('Content-Disposition', `attachment; filename="repo-audit.${json ? 'json' : 'md'}"`);
        return send(200, json ? state.report : markdownReport(state.report), json ? 'application/json' : 'text/markdown');
      }
      if (req.method !== 'POST') return send(404, { error: 'Not found' });
      const input = await body(req);
      if (route === 'api/cancel') { active?.controller.abort(); return send(200, { ok: true }); }
      if (active) return send(409, { error: 'An audit is already running. Cancel it or wait for completion.' });
      if (route === 'api/demo') { Object.assign(state, { report: demoReport(), phase: 'complete', demo: true, error: '', message: 'Synthetic demo loaded' }); return send(200, publicState()); }
      if (route === 'api/audit') {
        parseRepository(input.url);
        if (input.ai && (!parent || !state.models.some(m => m.id === input.model))) return send(400, { error: 'Select an available Copilot model, or turn off AI review.' });
        if (closed) return send(503, { error: 'Canvas is closing.' });
        Object.assign(state, { report: null, phase: 'inspecting', error: '', message: 'Starting inspection', demo: false });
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
    await Promise.all([job?.promise, new Promise(resolve => server.close(resolve))]);
  } };
}
