import { modelOptions } from './settings.js';
const $ = selector => document.querySelector(selector);
const key = 'repoAuditorRefresh';
const fields = ['repo-url', 'inspection-depth'];
const selects = ['model'];

export function takeRefreshView() {
  const view = history.state?.[key];
  if (!view) return null;
  const remaining = { ...history.state }; delete remaining[key];
  history.replaceState(remaining, '');
  return { ...view, tab: view.tab === 'score' ? 'overview' : view.tab === 'readiness' ? 'findings' : view.tab };
}

export async function reloadPage(view, { pending = null, restored = true, refresh } = {}) {
  const details = { ...pending?.details, ...captureDetails() };
  const values = Object.fromEntries([...fields, ...selects].map(id => [id, $(`#${id}`).value]));
  if (pending) for (const id of selects) values[id] = pending.values[id];
  const footerTop = pending && !restored ? pending.footerTop : $('.plugin-footer').getBoundingClientRect().top;
  const saved = { ...view, details, values, ai: $('#ai').checked, footerTop, scrollX };
  refreshStatus('Refreshing…', true);
  try { await refresh?.(); } catch { saved.updateRequestFailed = true; }
  // Keep one-use view state in this history entry, scoped to this canvas URL.
  history.replaceState({ ...history.state, [key]: saved }, '');
  history.scrollRestoration = 'manual';
  location.reload();
}

export function restoreReadingView(view) {
  if (!view) return;
  restoreDetails(view.details);
  for (const id of fields) if (view.values[id] !== undefined) $(`#${id}`).value = view.values[id];
  $('#ai').checked = view.ai;
}

export function captureDetails(root = document) {
  return Object.fromEntries([...root.querySelectorAll('details[data-view-key]')].map(el => [el.dataset.viewKey, el.open]));
}

export function restoreDetails(details, root = document) {
  for (const el of root.querySelectorAll('details[data-view-key]')) if (Object.hasOwn(details, el.dataset.viewKey)) el.open = details[el.dataset.viewKey];
}

export function restoreRunChoices(view, models) {
  if (!view) return;
  if (['standard', 'deep'].includes(view.values['inspection-depth'])) $('#inspection-depth').value = view.values['inspection-depth'];
  for (const id of selects) modelOptions($(`#${id}`), models, view.values[id]);
  $('#ai').checked = view.ai && models.length > 0;
  $('#model').disabled = !$('#ai').checked;
  if (view.values.model && !models.some(model => model.id === view.values.model)) {
    $('#ai-help').textContent = 'Your selected model is unavailable. Choose an available model for this run or update Settings.';
    $('#audit-options').open = true;
  }
}

export function restorePosition(view, focus = true) {
  if (!view) return;
  // Anchor to the footer so new evidence above it does not move the refresh control.
  scrollTo({ left: view.scrollX, top: scrollY + $('.plugin-footer').getBoundingClientRect().top - view.footerTop, behavior: 'instant' });
  if (focus && view.keyboard) $('#page-refresh').focus({ preventScroll: true });
  history.scrollRestoration = 'auto';
}

export function refreshStatus(message, busy = false) {
  $('#refresh-status').textContent = message;
  $('#page-refresh').setAttribute('aria-busy', String(busy));
}
