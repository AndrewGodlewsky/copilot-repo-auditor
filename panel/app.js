import { setupSettings, modelOptions } from './settings.js';
import { preferredModels } from './preferences.mjs';
import { setupToolbar } from './toolbar.js';
import { renderFindings, renderCoverage } from './results.js';
import { findingGroups, scoreCalculation, scoreAdjustmentsHtml, copilotFindingPrompt, copilotTopFixesPrompt } from './report-view.mjs';
import { assessmentLabel, assessmentReason, isReviewUnavailable, reviewIssueSummary, scoreUncertainty, scoreConfidence } from './assessment.mjs';
import { renderActivity, disconnectActivity } from './activity.js';
import { setupTheme } from './theme.js';
import { setupHistory } from './history.js';
import { $, $$ } from './dom.js';
import { escapeHtml as escape, safeGitHubLink, scoreBandId } from './shared-html.mjs';
import { takeRefreshView, reloadPage, restoreReadingView, restoreRunChoices, restorePosition, refreshStatus, captureDetails, restoreDetails } from './page-refresh.js';
const refreshView = takeRefreshView();
restoreReadingView(refreshView);
if (refreshView) refreshStatus('Reconnecting…', true);
let state, viewingSaved = null, transientError = '', tab = refreshView?.tab || 'overview', lastReportRevision = -1, lastPrefillRev = 0, pollSeq = 0, polling, models = [], modelsLoading = false, initialized = false, viewRestored = false;
const activeReport = () => viewingSaved?.report || state?.report || null;
async function copyPromptText(text, button) {
  if (!text) return;
  const original = button.dataset.originalLabel || button.textContent;
  button.dataset.originalLabel = original;
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else {
      const area = document.createElement('textarea');
      area.value = text; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
      document.body.append(area); area.select(); document.execCommand('copy'); area.remove();
    }
    button.textContent = 'Copied prompt';
    clearTimeout(button._copyTimer);
    button._copyTimer = setTimeout(() => { button.textContent = original; }, 2000);
  } catch {
    error('Could not copy to clipboard in this host. Select and copy the finding details manually.');
  }
}
async function api(path, data) {
  const response = await fetch(`api/${path}`, data === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const isJson = (response.headers.get('content-type') || '').toLowerCase().includes('json');
  const result = isJson ? await response.json().catch(() => ({})) : { error: await response.text().catch(() => '') };
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}
function error(message, { transient = false } = {}) {
  if (transient) transientError = message || '';
  const shown = transientError || message || '';
  $('#error').textContent = shown; $('#error').hidden = !shown;
}
function allowedHostsForReport(report) {
  const hosts = new Set(['github.com', ...(state?.settings?.allowedGitHubHosts || [])]);
  if (report?.repository?.host && report.repository.host !== 'local') hosts.add(report.repository.host.toLowerCase());
  try {
    if (report?.repository?.url) {
      const u = new URL(report.repository.url);
      if (u.protocol === 'https:' && !u.username && !u.password && !u.port) hosts.add(u.hostname.toLowerCase());
    }
  } catch {}
  return hosts;
}
function evidence(finding) {
  const report = activeReport();
  const allowed = [...allowedHostsForReport(report)];
  return `<div class="evidence">${finding.evidence.map(e => {
    const label = escape(e.path + (e.line ? `:${e.line}` : ''));
    const valid = safeGitHubLink(e.url, allowed);
    return report?.demo || !valid ? `<span>${label}</span>` : `<a href="${escape(valid)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  }).join('')}</div>`;
}
function nav(label, value, count = '') { return `<button type="button" class="nav-button ${tab === value ? 'active' : ''}" data-tab="${value}"${tab === value ? ' aria-current="page"' : ''}>${label}${count ? `<small>${escape(count)}</small>` : ''}</button>`; }
function captureReportFocus(container) {
  const active = document.activeElement;
  if (!active || !container.contains(active)) return null;
  if (active.dataset?.tab) return { selector: `button[data-tab="${CSS.escape(active.dataset.tab)}"]` };
  if (active.dataset?.copyFinding) return { selector: `button[data-copy-finding="${CSS.escape(active.dataset.copyFinding)}"]` };
  if (active.hasAttribute?.('data-copy-top-fixes')) return { selector: 'button[data-copy-top-fixes]' };
  const details = active.closest?.('details[data-view-key]');
  if (details && active.tagName === 'SUMMARY') return { selector: `details[data-view-key="${CSS.escape(details.dataset.viewKey)}"] > summary` };
  return null;
}
function renderReport(keepDetails = false) {
  const r = activeReport(); $('#report').hidden = !r; $('#empty').hidden = !!r; if (!r) { $('#report').replaceChildren(); return; }
  const details = keepDetails ? captureDetails($('#report')) : {};
  const savedFocus = keepDetails ? captureReportFocus($('#report')) : null;
  const groups = findingGroups(r);
  const priorities = groups.improvements;
  const score = r.score;
  const reviewCoverage = `${score.checks.filter(c => c.review && c.reviewed).length} / ${score.checks.filter(c => c.review).length} scoring responses${r.review.checklistTotal ? `; ${r.review.checklistReturned ?? r.readiness.checks.filter(c => c.assessment.reviewed).length} / ${r.review.checklistTotal} analysis responses` : ''}${score.riskChecks ? `; ${score.riskChecks.filter(c => c.reviewed).length} / ${score.riskChecks.length} risk responses` : ''}. Responses may identify insufficient evidence.`;
  const fallbackCount = r.review.fallbackChecks?.length || 0;
  const reviewMessage = {
    incomplete: [
      r.review.fallbackUsed ? 'AI review incomplete (deterministic fallback applied)' : 'AI review incomplete',
      r.review.fallbackUsed
        ? `Some AI assessments were missing after the follow-up. Deterministic fallback checks were applied to ${fallbackCount} section(s); remaining unreviewed items are not confirmed repository failures.`
        : 'Some assessments are still missing after the follow-up. Validated results are preserved. Rerun the audit with an available model to try again.',
    ],
    failed: [
      r.review.fallbackUsed ? 'AI review did not complete (deterministic fallback applied)' : 'AI review did not complete',
      r.review.fallbackUsed
        ? `${r.review.error} Deterministic fallback checks were applied to ${fallbackCount} eligible section(s); any remaining unreviewed items are not confirmed repository failures.`
        : r.review.error,
    ],
    cancelled: ['AI review cancelled', r.review.error],
  }[r.review.state];
  const progress = reviewMessage ? `<div class="review-note review-progress" role="status"><strong>${escape(reviewMessage[0])}.</strong> ${escape(reviewMessage[1])}<p>${escape(reviewCoverage)}</p></div>` : '';
  const issues = reviewIssueSummary(r);
  const rejectedNotice = issues.rejectedCount ? `<div class="review-note ${issues.unresolvedCount ? 'review-exclusions' : 'review-recovered'}" role="status"><strong>${escape(issues.title)}</strong> ${escape(issues.detail)}</div>` : '';
  const overview = `<section class="score-summary ${escape(score.band.id)}" aria-labelledby="score-title"><h2 id="score-title">AI development readiness</h2><div class="score-hero"><div class="score-number" aria-label="${escape(score.value)} out of 100"><strong>${escape(score.value)}</strong><span>/ 100</span></div><div class="score-verdict"><h3>${escape(score.band.label)}</h3><p>${escape(score.provisional ? 'Based on the evidence assessed so far. Some scoring or risk evidence remains unresolved.' : score.band.description)}</p></div></div><div class="band-scale" aria-label="Readiness bands">${score.bands.map(b => `<div class="band-segment ${escape(b.id)} ${score.band.id === b.id ? 'band-current' : ''}"><span>${escape(b.min)}–${escape(b.max)}</span><strong>${escape(b.label)}</strong></div>`).join('')}</div><div class="score-confidence"><span>${score.provisional ? `<strong>Provisional score</strong> · ${escape(scoreConfidence(score))}` : `<strong>${escape(scoreConfidence(score))}</strong>`}</span><a class="text-button" href="#score-breakdown">How this score is calculated</a></div>${score.provisional ? `<p class="score-disclaimer">${escape(scoreUncertainty(r))}</p>` : ''}${score.hasFailingCI ? '<p class="score-warning">CI is failing at this commit. Resolve the linked workflow failures before relying on its feedback.</p>' : ''}<p class="score-disclaimer">A preparation rating, not a certification of production safety.</p></section>`;
  const recommendations = `<div class="section-title"><h2>Recommended next steps</h2><div class="section-actions">${priorities.length ? '<button type="button" class="text-button" data-copy-top-fixes>Copy top fixes prompt</button>' : ''}<button type="button" class="text-button" data-tab="findings">View all findings</button></div></div><div class="action-list">${priorities.slice(0, 3).map((f, i) => `<article class="action"><span class="action-number">${i + 1}</span><div><h3>${escape(f.title)}</h3><p>${escape(f.action)}</p></div></article>`).join('') || '<div class="action"><p>No additional recommendations were returned. Review unmet and unassessed checks in the score breakdown.</p></div>'}</div>`;
  const statusLabels = { pass: 'Met', partial: 'Partially met', fail: 'Not met', unknown: 'Not assessed' };
  const scoreGroups = [...new Set(score.checks.map(c => c.category))];
  const breakdown = `<section id="score-breakdown" aria-labelledby="breakdown-title" tabindex="-1"><div class="section-title"><h2 id="breakdown-title">Score breakdown</h2><span>${scoreCalculation(score).base} / 100 base points</span></div><p class="breakdown-intro">Each check has a fixed weight. Met earns full points; partially met earns half. Not met and not assessed earn no points, but remain distinct. The final score is rounded to the nearest whole number.</p>${scoreAdjustmentsHtml(r, escape, items => evidence({ evidence: items }))}${scoreGroups.map(id => { const checks = score.checks.filter(c => c.category === id); return `<section class="score-group"><div class="section-title"><h3>${escape(r.categories.find(c => c.id === id)?.name || id)}</h3><span>${checks.reduce((n, c) => n + c.earned, 0)} / ${checks.reduce((n, c) => n + c.weight, 0)} points</span></div>${checks.map(c => `<details class="score-check" data-view-key="score:${escape(c.id)}"><summary><span>${escape(c.label)}</span><span class="check-status ${c.status}${isReviewUnavailable(r.review, c) ? ' review-failed' : ''}">${escape(c.review && c.status === 'unknown' ? assessmentLabel(r.review, c) : statusLabels[c.status])}</span><strong>${c.earned} / ${c.weight}</strong></summary><div class="score-check-body"><div class="source">${escape(c.source)}</div><p>${escape(c.review && c.status === 'unknown' ? assessmentReason(r.review, c) : c.reason)}</p>${evidence(c)}</div></details>`).join('')}</section>`; }).join('')}</section>`;
  const findings = renderFindings(r, state.settings, escape, evidence);
  const limits = renderCoverage(r, escape);
  const shortSha = String(r.repository?.sha || '').slice(0, 7);
  const capturedLabel = Number.isFinite(Date.parse(r.capturedAt)) ? new Date(r.capturedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  const exportBase = viewingSaved ? `api/history/${encodeURIComponent(viewingSaved.entry.id)}` : 'api/export';
  const savedBanner = viewingSaved ? `<div class="saved-scan-banner" role="status"><span>Viewing saved scan from ${escape(new Date(viewingSaved.entry.scannedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }))} (<code>${escape(String(viewingSaved.entry.repository?.sha || '').slice(0, 7))}</code>).</span><div class="saved-scan-banner-actions"><button type="button" class="text-button" data-saved-back>Back to History</button><button type="button" class="text-button" data-saved-close>${state?.report ? 'Return to current audit' : 'Close saved scan'}</button></div></div>` : '';
  $('#report').innerHTML = `${savedBanner}${r.demo ? '<div class="demo-banner"><strong>Demo report.</strong> Synthetic repository and illustrative Copilot findings. Evidence labels are examples, not live repository links.</div>' : ''}<div class="report-header"><div><h2 class="repo-name">${escape(r.repository.fullName)}</h2><div class="repo-meta"><span>${r.repository.private ? 'Private repository' : 'Public repository'}</span><span>${escape(r.repository.branch)}</span>${shortSha ? `<code>${escape(shortSha)}</code>` : ''}${capturedLabel ? `<span>${escape(capturedLabel)}</span>` : ''}</div></div><div class="exports" aria-label="Export report"><span class="exports-label">Export:</span><a href="${exportBase}.html" download>HTML</a><a href="${exportBase}.md" download>Markdown</a><a href="${exportBase}.json" download>JSON</a>${viewingSaved ? '' : '<a href="api/export.sarif" download>SARIF</a>'}</div></div>${progress}${rejectedNotice}<div class="report-layout"><nav class="report-nav" aria-label="Report sections">${nav('Overview', 'overview')}${nav('Findings', 'findings', groups.improvements.length)}${nav('Audit coverage', 'limits')}</nav><div class="report-content">${tab === 'overview' ? overview + recommendations + breakdown : tab === 'limits' ? limits : findings}${!['complete', 'not-run'].includes(r.review.state) ? '' : r.review.state === 'not-run' ? `<div class="review-note"><strong>Copilot review: ${escape(r.review.state.replaceAll('-', ' '))}.</strong> ${escape(r.review.error || 'Include a Copilot review to assess instruction quality and the relevance of sampled tests.')}</div>` : `<p class="report-footnote">Copilot assessment: ${escape(r.review.model)}. ${escape(r.review.filesSent)} file excerpts reviewed. ${escape(reviewCoverage)} Confirm suggestions against your project’s requirements.</p>`}</div></div>`;
  restoreDetails(details, $('#report'));
  if (savedFocus) $('#report').querySelector(savedFocus.selector)?.focus({ preventScroll: true });
}
async function refresh({ render = true } = {}) {
  const seq = ++pollSeq;
  try {
    const previousRun = state?.runStartedAt, previousReport = state?.report;
    const next = await api(lastReportRevision >= 0 ? `state?reportRevision=${lastReportRevision}` : 'state');
    if (seq !== pollSeq) return;
    state = next.reportUnchanged ? { ...next, report: previousReport } : next;
    const busy = ['inspecting', 'reviewing'].includes(state.phase) || state.history?.state === 'saving' || ['checking', 'installing'].includes(state.pluginUpdate?.state);
    renderActivity(state);
    if (initialized) showRefreshStatus();
    $('#run').disabled = busy || !initialized;
    $('#run').classList.toggle('is-busy', busy);
    $('#cancel').hidden = !['inspecting', 'reviewing'].includes(state.phase);
    $('#cancel').disabled = false;
    toolbarUI.updateStatus(state.pluginUpdate);
    error(state.error);
    historyUI.update(state);
    if (state.prefill && state.prefill.rev > lastPrefillRev) {
      lastPrefillRev = state.prefill.rev;
      if (typeof state.prefill.url === 'string' && state.prefill.url) $('#repo-url').value = state.prefill.url;
      if (state.prefill.depth && ['standard', 'deep'].includes(state.prefill.depth)) $('#inspection-depth').value = state.prefill.depth;
      if (typeof state.prefill.includeCopilot === 'boolean' && !$('#ai').disabled) $('#ai').checked = state.prefill.includeCopilot;
      updateAuditOptions();
    }
    if (render && !next.reportUnchanged && state.reportRevision !== lastReportRevision) {
      lastReportRevision = state.reportRevision ?? -1;
      renderReport(previousRun === state.runStartedAt);
    }
    $('#empty').hidden = busy || !!activeReport();
    clearTimeout(polling); if (busy) polling = setTimeout(refresh, 700);
  } catch (e) { if (seq !== pollSeq) return; disconnectActivity(); refreshStatus('Connection lost. Try Refresh again or reopen Repository Auditor.'); error(`The canvas connection was lost. Close and reopen Repository Auditor. ${e.message}`); }
}
$('#audit-form').addEventListener('submit', async event => {
  event.preventDefault(); error('', { transient: true }); viewingSaved = null;
  $('#run').disabled = true; $('#run').classList.add('is-busy');
  try { await api('audit', { url: $('#repo-url').value.trim(), ai: $('#ai').checked, model: $('#model').value, depth: $('#inspection-depth').value }); tab = state.settings.defaultView; await refresh(); }
  catch (e) { error(e.message, { transient: true }); $('#run').disabled = false; $('#run').classList.remove('is-busy'); }
});
$('#cancel').addEventListener('click', async () => {
  $('#cancel').disabled = true; error('', { transient: true });
  try { await api('cancel', {}); await refresh(); }
  catch (e) { error(e.message, { transient: true }); $('#cancel').disabled = false; }
});
$('#report').addEventListener('click', event => {
  if (event.target.closest('button[data-saved-back]')) { historyUI.open('history-open'); return; }
  if (event.target.closest('button[data-saved-close]')) { viewingSaved = null; renderReport(); $('#empty').hidden = !!activeReport(); return; }
  const currentReport = activeReport();
  const copyFinding = event.target.closest('button[data-copy-finding]');
  if (copyFinding && currentReport) {
    const found = currentReport.findings.find(f => f.id === copyFinding.dataset.copyFinding);
    if (found) copyPromptText(copilotFindingPrompt(currentReport, found), copyFinding);
    return;
  }
  const copyTop = event.target.closest('button[data-copy-top-fixes]');
  if (copyTop && currentReport) { copyPromptText(copilotTopFixesPrompt(currentReport), copyTop); return; }
  const target = event.target.closest('button[data-tab]'); if (!target) return;
  const jumpToSection = !target.closest('.report-nav');
  tab = target.dataset.tab; renderReport();
  $('#report .report-content h2')?.setAttribute('tabindex', '-1'); $('#report .report-content h2')?.focus({ preventScroll: true });
  if (jumpToSection) $('#report .report-nav').scrollIntoView({ block: 'start', behavior: 'instant' });
});
function updateAuditOptions() {
  $('#model').disabled = modelsLoading || !$('#ai').checked;
  const depthPrefix = $('#inspection-depth').value === 'deep' ? 'Deep inspection · ' : '';
  if (modelsLoading) {
    $('#audit-option-summary').textContent = `${depthPrefix}Checking Copilot models…`;
    return;
  }
  $('#audit-option-summary').textContent = depthPrefix + ($('#ai').checked ? `AI review · ${$('#model').selectedOptions[0]?.textContent || 'Choose a model'}` : 'File inspection only');
}
$('#ai').addEventListener('change', updateAuditOptions);
$('#model').addEventListener('change', updateAuditOptions);
$('#inspection-depth').addEventListener('change', updateAuditOptions);
function applyReadingPreferences(preferences, view) {
  document.documentElement.dataset.textSize = preferences.textSize;
  document.documentElement.dataset.reduceMotion = String(preferences.reduceMotion);
  themeUI.apply(preferences.theme);
  tab = view?.tab || preferences.defaultView; renderReport();
  restoreReadingView(view);
}
function applyPreferences(preferences, reading = true) {
  state.settings = preferences; if (reading) applyReadingPreferences(preferences);
  const selected = preferredModels(preferences, models);
  $('#inspection-depth').value = preferences.inspectionDepth;
  modelOptions($('#model'), models, selected.audit);
  $('#ai').checked = preferences.includeCopilot && state.aiAvailable && models.length > 0;
  $('#ai').disabled = !models.length; $('#model').disabled = !$('#ai').checked;
  updateAuditOptions();
  if (state.modelError || selected.audit && !models.some(m => m.id === selected.audit)) $('#audit-options').open = true;
  $('#ai-help').textContent = !state.aiAvailable ? 'Standalone preview supports file inspection. Open this plugin in Copilot desktop to include AI review.' : state.modelError || (selected.audit && !models.some(m => m.id === selected.audit) ? 'Your saved default model is unavailable. Choose an available model for this run or update Settings.' : 'Copilot review sends sampled file contents to your selected Copilot model and may use AI credits.');
}
const settingsUI = setupSettings({ api, onSaved: applyPreferences });
const historyUI = setupHistory({
  api,
  escape,
  scoreBandId,
  onChange: refresh,
  onViewReport: (entry, savedReport) => { viewingSaved = { entry, report: savedReport }; tab = state?.settings?.defaultView || 'overview'; renderReport(); $('#report').scrollIntoView({ block: 'start', behavior: 'instant' }); },
  onAuditAgain: url => { viewingSaved = null; $('#repo-url').value = url; $('#run').focus({ preventScroll: true }); },
  initialView: refreshView?.history,
});
const themeUI = setupTheme({ api, onSaved: preferences => { state.settings = preferences; }, onError: msg => error(msg, { transient: true }) });
function showRefreshStatus() {
  const update = state?.pluginUpdate;
  const pending = ['checking', 'installing'].includes(update?.state);
  if (refreshView?.updateRequestFailed && !pending) refreshStatus('Page reloaded. The update request could not be confirmed; try Refresh again.');
  else if (update?.state && update.state !== 'idle') refreshStatus([update.message, ...(update.warnings || [])].join(' '), pending);
  else if (refreshView) refreshStatus('Page reloaded and reconnected.');
}
const toolbarUI = setupToolbar({ api, reload: details => reloadPage({ tab, history: historyUI.snapshot(), ...details }, { pending: initialized ? null : refreshView, restored: viewRestored, refresh: () => api('plugin-refresh', {}) }) });
await refresh({ render: false });
if (state) {
  const initialPreferences = state.settings;
  try { const saved = await api('settings'); if (state.settings === initialPreferences) { state.settings = saved.settings; state.settingsWarning = saved.warning; } } catch { /* Initial state still contains validated preferences. */ }
  lastReportRevision = state.reportRevision ?? -1;
  applyReadingPreferences(state.settings, refreshView);
  let interacted = false;
  const reconnectEvents = new AbortController();
  for (const event of ['pointerdown', 'wheel', 'touchstart', 'keydown']) window.addEventListener(event, () => { interacted = true; }, { passive: true, signal: reconnectEvents.signal });
  await historyUI.restore();
  await new Promise(requestAnimationFrame);
  if (!interacted) restorePosition(refreshView);
  viewRestored = true;
  const busy = ['inspecting', 'reviewing'].includes(state.phase) || state.history?.state === 'saving' || ['checking', 'installing'].includes(state.pluginUpdate?.state);
  $('#inspection-depth').value = state.settings.inspectionDepth;
  if (state.aiAvailable) {
    modelsLoading = true;
    $('#ai').checked = false; $('#ai').disabled = true;
    updateAuditOptions();
  }
  initialized = true; $('#run').disabled = busy;
  if (state.settingsWarning) { $('#settings-status').textContent = state.settingsWarning; $('#settings-status').hidden = false; }
  if (state.aiAvailable) {
    const result = await api('models').catch(() => ({ models: [], error: 'Could not load Copilot models.' }));
    models = result.models; state.modelError = result.error; modelsLoading = false;
  }
  const typedUrl = $('#repo-url').value;
  const choices = refreshView && { ...refreshView, ai: $('#ai').checked, values: { ...refreshView.values, 'inspection-depth': $('#inspection-depth').value } };
  settingsUI.setModels(models); applyPreferences(state.settings, false);
  restoreRunChoices(choices, models);
  if (typedUrl && $('#repo-url').value !== typedUrl) $('#repo-url').value = typedUrl;
  updateAuditOptions();
  reconnectEvents.abort();
  if (refreshView || (state.pluginUpdate?.state && state.pluginUpdate.state !== 'idle')) {
    showRefreshStatus();
    if (refreshView && !interacted) restorePosition(refreshView, false);
  }
} else if (refreshView) refreshStatus('Could not reconnect. Try Refresh again or close and reopen the plugin.');
history.scrollRestoration = 'auto';
