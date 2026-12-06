import { setupExperiment } from './experiment.js';
import { setupSettings, modelOptions } from './settings.js';
import { preferredModels } from './preferences.mjs';
import { setupToolbar } from './toolbar.js';
import { renderReadiness } from './readiness.js';
import { assessmentLabel, assessmentReason } from './assessment.mjs';
import { renderActivity, disconnectActivity } from './activity.js';
import { setupTheme } from './theme.js';
import { setupHistory } from './history.js';
import { takeRefreshView, reloadPage, restoreReadingView, restoreRunChoices, restorePosition, refreshStatus, captureDetails, restoreDetails } from './page-refresh.js';
const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const slug = status => status.toLowerCase().replaceAll(' ', '-');
const badge = status => `<span class="badge ${slug(status)}">${escape(status)}</span>`;
const refreshView = takeRefreshView();
restoreReadingView(refreshView);
if (refreshView) refreshStatus('Reconnecting…', true);
let state, tab = refreshView?.tab || 'overview', category = refreshView?.category || '', reportKey = '', polling, models = [], initialized = false, viewRestored = false;
async function api(path, data) {
  const response = await fetch(`api/${path}`, data === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Request failed.'); return result;
}
function error(message) { $('#error').textContent = message; $('#error').hidden = !message; }
function evidence(finding) {
  return `<div class="evidence">${finding.evidence.map(e => {
    const label = escape(e.path + (e.line ? `:${e.line}` : ''));
    let valid = false; try { const u = new URL(e.url); valid = u.protocol === 'https:' && u.hostname === 'github.com' && !u.username && !u.password; } catch {}
    return state.report.demo || !valid ? `<span>${label}</span>` : `<a href="${escape(e.url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  }).join('')}</div>`;
}
function nav(label, value, count = '') { return `<button type="button" class="nav-button ${tab === value && !category ? 'active' : ''}" data-tab="${value}" aria-pressed="${tab === value && !category}">${label}${count ? `<small>${count}</small>` : ''}</button>`; }
function renderReport(keepDetails = false) {
  const r = state.report; $('#report').hidden = !r; $('#empty').hidden = !!r; if (!r) { $('#report').replaceChildren(); return; }
  const details = keepDetails ? captureDetails($('#report')) : {};
  const rank = f => f.status === 'Blocked' ? 0 : f.source === 'Copilot assessment' ? 1 : 2;
  const priorities = r.findings.filter(f => ['Blocked', 'Needs attention'].includes(f.status)).sort((a, b) => rank(a) - rank(b));
  const score = r.score;
  const summary = r.review.summary || (r.review.state === 'running' ? 'File and CI inspection has finished. Copilot is assessing the quality of the sampled instructions, project context, and tests.' : 'The file checks establish a starting point. Include Copilot review to assess the quality of the instructions, project context, and sampled tests.');
  const reviewCoverage = `${score.checks.filter(c => c.review && c.reviewed).length} / ${score.checks.filter(c => c.review).length} scoring responses; ${r.readiness.checks.filter(c => c.assessment.reviewed).length} / ${r.readiness.checks.length} checklist responses. Responses may identify insufficient evidence.`;
  const reviewMessage = {
    incomplete: ['AI review incomplete', 'Some assessments are still missing after the follow-up. Validated results are preserved. Rerun the audit with an available model to try again.'],
    failed: ['AI review failed', r.review.error],
    cancelled: ['AI review cancelled', r.review.error],
  }[r.review.state];
  const progress = reviewMessage ? `<div class="review-note review-progress" role="status"><strong>${escape(reviewMessage[0])}.</strong> ${escape(reviewMessage[1])}<p>${escape(reviewCoverage)}</p></div>` : '';
  const rejectedNotice = r.review.rejectedItems?.length ? `<div class="review-note review-exclusions" role="status"><strong>Some AI output was excluded.</strong> ${r.review.rejectedItems.length} response issue(s) were recorded; validated results were retained. Missing scoring and checklist answers receive one targeted follow-up. See Show Logs or export the report for details.</div>` : '';
  const observed = `<table class="category-table"><thead><tr><th scope="col">Area</th><th scope="col">Observed status</th></tr></thead><tbody>${r.categories.map(c => `<tr><td><button data-category="${c.id}">${escape(c.name)}</button><small>${escape(c.summary)}</small></td><td>${badge(c.status)}</td></tr>`).join('')}</tbody></table>`;
  const overview = `<section class="score-summary ${score.band.id}" aria-labelledby="score-title"><h2 id="score-title">AI development readiness</h2><div class="score-hero"><div class="score-number" aria-label="${score.value} out of 100"><strong>${score.value}</strong><span>/ 100</span></div><div class="score-verdict"><h3>${escape(score.band.label)}</h3><p>${escape(score.provisional ? 'Based on the evidence assessed so far. Unassessed checks have not earned points yet.' : score.band.description)}</p></div></div><div class="band-scale" aria-label="Readiness bands">${score.bands.map(b => `<div class="band-segment ${b.id} ${score.band.id === b.id ? 'band-current' : ''}"><span>${b.min}–${b.max}</span><strong>${escape(b.label)}</strong></div>`).join('')}</div><div class="score-confidence"><span>${score.provisional ? `<strong>Provisional score</strong> · ${score.unknownPoints} points not yet assessed` : '<strong>All scoring checks assessed</strong>'}</span><button class="text-button" data-tab="score">How this score is calculated</button></div>${score.hasFailingCI ? '<p class="score-warning">CI is failing at this commit. Resolve the linked workflow failures before relying on its feedback.</p>' : ''}<p class="score-disclaimer">A preparation rating, not a certification of production safety.</p></section><p class="overview-summary">${escape(summary)}</p><div class="section-title"><h2>Recommended next steps</h2><button class="text-button" data-tab="findings">View all findings</button></div><div class="action-list">${priorities.slice(0, 3).map((f, i) => `<article class="action"><span class="action-number">${i + 1}</span><div><h3>${escape(f.title)}</h3><p>${escape(f.action)}</p></div></article>`).join('') || '<div class="action"><p>No confirmed improvements were identified. Any unassessed checks still need review.</p></div>'}</div>`;
  const statusLabels = { pass: 'Met', partial: 'Partially met', fail: 'Not met', unknown: 'Not assessed' };
  const scoreGroups = [...new Set(score.checks.map(c => c.category))];
  const breakdown = `<div class="section-title"><h2>Score breakdown</h2><span>${score.value} / 100</span></div><p class="breakdown-intro">Each check has a fixed weight. Met earns full points; partially met earns half. Not met and not assessed earn no points, but remain distinct. The total is rounded to the nearest whole number.</p>${scoreGroups.map(id => { const checks = score.checks.filter(c => c.category === id); return `<section class="score-group"><div class="section-title"><h3>${escape(r.categories.find(c => c.id === id)?.name || id)}</h3><span>${checks.reduce((n, c) => n + c.earned, 0)} / ${checks.reduce((n, c) => n + c.weight, 0)} points</span></div>${checks.map(c => `<details class="score-check" data-view-key="score:${escape(c.id)}"><summary><span>${escape(c.label)}</span><span class="check-status ${c.status}">${escape(c.review && c.status === 'unknown' ? assessmentLabel(r.review, c) : statusLabels[c.status])}</span><strong>${c.earned} / ${c.weight}</strong></summary><div class="score-check-body"><div class="source">${escape(c.source)}</div><p>${escape(c.review && c.status === 'unknown' ? assessmentReason(r.review, c) : c.reason)}</p>${evidence(c)}</div></details>`).join('')}</section>`; }).join('')}<div class="section-title"><h2>Category observations</h2></div>${observed}`;
  const selected = r.findings.filter(f => !category || f.category === category);
  const findings = `<div class="section-title"><h2>${category ? escape(r.categories.find(c => c.id === category)?.name) : 'All findings'}</h2><span>${selected.length} observations</span></div><p class="breakdown-intro">Findings include file and CI observations, plus Copilot assessments when available. Each item identifies its source. Unknown means more evidence is needed, not a confirmed defect.</p>${selected.map((f, i) => `<details class="finding" data-view-key="finding:${escape(f.id)}" ${state.settings.findingDetails === 'expanded' || state.settings.findingDetails === 'first-two' && i < 2 ? 'open' : ''}><summary><h3>${escape(f.title)}</h3>${badge(f.status)}</summary><div class="finding-body"><div class="source">${escape(f.source)}</div><p>${escape(f.detail)}</p><p class="next-step"><strong>Next step</strong>${escape(f.action)}</p>${evidence(f)}</div></details>`).join('')}`;
  const limits = `<div class="limits"><h2>What this audit can tell you</h2><div class="facts"><div class="fact"><strong>${r.coverage.filesRead}</strong><span>Files inspected (limit ${r.coverage.limit})</span></div><div class="fact"><strong>${r.coverage.treeEntries}</strong><span>Tree entries observed</span></div><div class="fact"><strong>${r.coverage.skipped.length}</strong><span>Selected files unavailable</span></div></div><p>Tree discovery: <strong>${r.coverage.treeComplete ? 'Complete' : 'Partial'}</strong>. Source: ${escape(r.repository.access)}. Default branch: ${escape(r.repository.branch)}.</p><ul>${r.limitations.map(l => `<li>${escape(l)}</li>`).join('')}</ul>${r.coverage.skipped.length ? `<h3>Unavailable files</h3><ul>${r.coverage.skipped.map(f => `<li>${escape(f.path)}: ${escape(f.reason)}</li>`).join('')}</ul>` : ''}<h3>How to read the ratings</h3><p>Ready: the stated criterion is supported. Needs attention: an improvement is indicated. Blocked: a check failed at this commit. Unknown: evidence is insufficient. Not applicable: the criterion does not appear relevant and needs owner confirmation.</p><p class="help">Rubric ${escape(r.rubricVersion)}. Findings are not a security audit or a prediction of agent performance.</p></div>`;
  $('#report').innerHTML = `${r.demo ? '<div class="demo-banner"><strong>Demo report.</strong> Synthetic repository and illustrative Copilot findings. Evidence labels are examples, not live repository links.</div>' : ''}<div class="report-header"><div><h2 class="repo-name">${escape(r.repository.fullName)}</h2><div class="repo-meta"><span>${r.repository.private ? 'Private repository' : 'Public repository'}</span><span>${escape(r.repository.branch)}</span><code>${escape(r.repository.sha.slice(0, 7))}</code><span>${escape(new Date(r.capturedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))}</span></div></div><div class="exports"><a href="api/export.html" download="repo-audit.html">Download HTML</a><a href="api/export.md" download="repo-audit.md">Export Markdown</a><a href="api/export.json" download="repo-audit.json">JSON</a></div></div>${progress}${rejectedNotice}<div class="report-layout"><nav class="report-nav" aria-label="Report sections">${nav('Overview', 'overview')}${nav('Score breakdown', 'score')}${nav('Findings', 'findings', r.findings.length)}${nav('Readiness checklist', 'readiness')}${nav('Inspection limits', 'limits')}${tab === 'overview' ? '' : `<div class="nav-heading">Explore an area</div>${r.categories.map(c => `<button class="nav-button category-nav ${category === c.id ? 'active' : ''}" data-category="${c.id}" aria-pressed="${category === c.id}">${escape(c.name)}<span class="nav-dot ${slug(c.status)}" aria-hidden="true"></span></button>`).join('')}`}</nav><div class="report-content">${tab === 'overview' ? overview : tab === 'score' ? breakdown : tab === 'limits' ? limits : tab === 'readiness' ? renderReadiness(r, escape, evidence) : findings}${!['complete', 'not-run'].includes(r.review.state) ? '' : r.review.state === 'not-run' ? `<div class="review-note"><strong>Copilot review: ${escape(r.review.state.replaceAll('-', ' '))}.</strong> ${escape(r.review.error || 'Include a Copilot review to assess instruction quality and the relevance of sampled tests.')}</div>` : `<p class="report-footnote">Copilot assessment: ${escape(r.review.model)}. ${r.review.filesSent} file excerpts reviewed. ${escape(reviewCoverage)} Confirm suggestions against your project’s requirements.</p>`}</div></div>`;
  restoreDetails(details, $('#report'));
}
async function refresh() {
  try {
    const previousRun = state?.runStartedAt;
    state = await api('state'); const busy = ['inspecting', 'reviewing', 'experimenting'].includes(state.phase) || state.history?.state === 'saving' || ['checking', 'installing'].includes(state.pluginUpdate?.state);
    renderActivity(state);
    if (initialized) showRefreshStatus();
    $('#run').disabled = busy || !initialized; $('#cancel').hidden = !['inspecting', 'reviewing', 'experimenting'].includes(state.phase);
    experimentUI.render(state, busy, previousRun === state.runStartedAt);
    error(state.error);
    historyUI.update(state);
    const key = JSON.stringify(state.report); if (key !== reportKey) { reportKey = key; renderReport(previousRun === state.runStartedAt); }
    $('#empty').hidden = busy || !!state.report;
    clearTimeout(polling); if (busy) polling = setTimeout(refresh, 700);
  } catch (e) { disconnectActivity(); refreshStatus('Connection lost. Try Refresh again or reopen Repository Auditor.'); error(`The canvas connection was lost. Close and reopen Repository Auditor. ${e.message}`); }
}
$('#audit-form').addEventListener('submit', async event => {
  event.preventDefault(); error('');
  try { await api('audit', { url: $('#repo-url').value.trim(), ai: $('#ai').checked, model: $('#model').value }); tab = state.settings.defaultView; category = ''; await refresh(); } catch (e) { error(e.message); }
});
$('#cancel').addEventListener('click', async () => { try { await api('cancel', {}); await refresh(); } catch (e) { error(e.message); } });
$('#report').addEventListener('click', event => {
  const target = event.target.closest('button[data-tab],button[data-category]'); if (!target) return;
  category = target.dataset.category || ''; tab = category ? 'findings' : target.dataset.tab; renderReport();
  $('#report .report-content h2')?.setAttribute('tabindex', '-1'); $('#report .report-content h2')?.focus({ preventScroll: true });
});
$('#ai').addEventListener('change', () => { $('#model').disabled = !$('#ai').checked; });
const experimentUI = setupExperiment({ api, refresh, error });
function applyReadingPreferences(preferences, view) {
  document.documentElement.dataset.textSize = preferences.textSize;
  document.documentElement.dataset.reduceMotion = String(preferences.reduceMotion);
  themeUI.apply(preferences.theme);
  tab = view?.tab || preferences.defaultView; category = view?.category || ''; renderReport();
  restoreReadingView(view);
}
function applyPreferences(preferences, reading = true) {
  state.settings = preferences; if (reading) applyReadingPreferences(preferences);
  const selected = preferredModels(preferences, models);
  modelOptions($('#model'), models, selected.audit);
  $('#ai').checked = preferences.includeCopilot && state.aiAvailable && models.length > 0;
  $('#ai').disabled = !models.length; $('#model').disabled = !$('#ai').checked;
  experimentUI.setModels(models, preferences);
  $('#ai-help').textContent = !state.aiAvailable ? 'Standalone preview supports file inspection. Open this plugin in Copilot desktop to include AI review.' : state.modelError || (selected.audit && !models.some(m => m.id === selected.audit) ? 'Your saved default model is unavailable. Choose an available model for this run or update Settings.' : 'Copilot review sends sampled file contents to your selected Copilot model and may use AI credits.');
  if (['inspecting', 'reviewing', 'experimenting'].includes(state.phase) || state.history?.state === 'saving') $('#experiment-run').disabled = true;
}
const settingsUI = setupSettings({ api, onSaved: applyPreferences });
const historyUI = setupHistory({ api, onChange: refresh });
const themeUI = setupTheme({ api, onSaved: preferences => { state.settings = preferences; }, onError: error });
function showRefreshStatus() {
  const update = state?.pluginUpdate;
  const pending = ['checking', 'installing'].includes(update?.state);
  if (refreshView?.updateRequestFailed && !pending) refreshStatus('Page reloaded. The update request could not be confirmed; try Refresh again.');
  else if (update?.state && update.state !== 'idle') refreshStatus([update.message, ...(update.warnings || [])].join(' '), pending);
  else if (refreshView) refreshStatus('Page reloaded and reconnected.');
}
setupToolbar({ api, reload: details => reloadPage({ tab, category, ...details }, { pending: initialized ? null : refreshView, restored: viewRestored, refresh: () => api('plugin-refresh', {}) }) });
await refresh();
if (state) {
  applyReadingPreferences(state.settings, refreshView);
  const initialPreferences = state.settings;
  try { const saved = await api('settings'); if (state.settings === initialPreferences) { state.settings = saved.settings; state.settingsWarning = saved.warning; } } catch { /* Initial state still contains validated preferences. */ }
  applyReadingPreferences(state.settings, refreshView);
  await new Promise(requestAnimationFrame);
  restorePosition(refreshView);
  viewRestored = true;
  let interacted = false;
  const reconnectEvents = new AbortController();
  for (const event of ['pointerdown', 'wheel', 'touchstart', 'keydown']) window.addEventListener(event, () => { interacted = true; }, { passive: true, signal: reconnectEvents.signal });
  if (state.aiAvailable) {
    const result = await api('models').catch(() => ({ models: [], error: 'Could not load Copilot models.' }));
    models = result.models; state.modelError = result.error;
  }
  const choices = refreshView && { ...refreshView, ai: $('#ai').checked, values: { ...refreshView.values, 'experiment-image': $('#experiment-image').value } };
  settingsUI.setModels(models); applyPreferences(state.settings, false);
  restoreRunChoices(choices, models);
  reconnectEvents.abort();
  if (refreshView) {
    showRefreshStatus();
    if (!interacted) restorePosition(refreshView, false);
  }
  const busy = ['inspecting', 'reviewing', 'experimenting'].includes(state.phase) || state.history?.state === 'saving' || ['checking', 'installing'].includes(state.pluginUpdate?.state);
  initialized = true; $('#run').disabled = busy; experimentUI.render(state, busy, true);
  if (state.settingsWarning) { $('#settings-status').textContent = state.settingsWarning; $('#settings-status').hidden = false; }
} else if (refreshView) refreshStatus('Could not reconnect. Try Refresh again or close and reopen the plugin.');
