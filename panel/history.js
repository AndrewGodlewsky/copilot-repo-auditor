const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const labels = { complete: 'AI review complete', incomplete: 'AI review incomplete', failed: 'AI review failed', cancelled: 'AI review cancelled', 'not-run': 'File inspection only' };
const scanTime = value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
function repoLink(value) { try { const u = new URL(value); return u.protocol === 'https:' && u.hostname.includes('.') && !/^\d+(?:\.\d+){3}$/.test(u.hostname) && !u.username && !u.password && !u.port ? u.href : ''; } catch { return ''; } }

export const historyRubricLabel = entry => entry.rubricVersion ? `Rubric ${entry.rubricVersion}` : 'Rubric not recorded';
export function historyComparison(entries) {
  const versions = new Set(entries.map(entry => entry.rubricVersion).filter(Boolean));
  return [versions.size > 1 && 'Scores from different rubric versions are not directly comparable; score sorting uses the saved numbers without normalizing them.', entries.some(entry => !entry.rubricVersion) && 'Some saved scans have no recorded rubric version. Their scores cannot be compared reliably with other scans.'].filter(Boolean).join(' ');
}

export function historyView(entries, { query = '', review = 'all', sort = 'newest' } = {}) {
  const indexed = entries.map(entry => ({ entry, scanned: Date.parse(entry.scannedAt), saved: Date.parse(entry.savedAt) }));
  const newest = (a, b) => b.scanned - a.scanned || b.saved - a.saved || a.entry.id.localeCompare(b.entry.id);
  indexed.sort(newest);
  const search = query.trim().toLowerCase();
  const filtered = indexed.filter(({ entry }) => entry.repository.fullName.toLowerCase().includes(search) && (review === 'all' || entry.reviewState === review));
  if (sort === 'oldest') filtered.sort((a, b) => -newest(a, b));
  if (sort === 'highest') filtered.sort((a, b) => b.entry.score - a.entry.score || newest(a, b));
  if (sort === 'lowest') filtered.sort((a, b) => a.entry.score - b.entry.score || newest(a, b));
  return { matches: filtered.map(item => item.entry), scans: entries.length, repositories: new Set(entries.map(entry => entry.repository.fullName.toLowerCase())).size, latest: indexed[0]?.entry.scannedAt };
}

export function setupHistory({ api, onChange, initialView }) {
  const screen = $('#history-view'); let visible = false, loaded = false, entries = [], pending = '', clearingAll = false, deleting = false, generation = 0, revision = '', skipped = 0;
  let auditScroll = initialView?.auditScroll || { x: 0, y: 0 }, returnFocus = initialView?.returnFocus || 'history-open';
  const filters = () => ({ query: $('#history-search').value, review: $('#history-review').value, sort: $('#history-sort').value });
  $('#history-search').value = typeof initialView?.query === 'string' ? initialView.query.slice(0, 256) : '';
  $('#history-review').value = initialView?.review || 'all'; if (!$('#history-review').value) $('#history-review').value = 'all';
  $('#history-sort').value = initialView?.sort || 'newest'; if (!$('#history-sort').value) $('#history-sort').value = 'newest';
  const error = message => { $('#history-error').textContent = message; $('#history-error').hidden = !message; };
  const controls = loading => { $('#history-reload').disabled = loading || deleting; for (const id of ['history-search', 'history-review', 'history-sort', 'history-clear', 'history-clear-all', 'history-clear-confirm-yes', 'history-clear-confirm-no']) { const el = $(`#${id}`); if (el) el.disabled = deleting; } $('#history-list').setAttribute('aria-busy', String(loading || deleting)); };
  function render() {
    const view = historyView(entries, filters());
    const warning = [skipped ? `${skipped} saved report(s) could not be read. Other history remains available. Check the local history folder for damaged or incomplete files.` : '', historyComparison(view.matches)].filter(Boolean).join(' ');
    $('#history-warning').textContent = warning; $('#history-warning').hidden = !warning;
    $('#history-overview').hidden = !loaded;
    $('#history-total').textContent = view.scans; $('#history-repos').textContent = view.repositories;
    $('#history-latest').textContent = view.latest ? scanTime(view.latest) : 'No scans yet';
    $('#history-empty').hidden = !loaded || entries.length > 0;
    $('#history-no-results').hidden = !loaded || entries.length === 0 || view.matches.length > 0;
    const clearAllBtn = $('#history-clear-all'), clearConfirm = $('#history-clear-confirm');
    if (clearAllBtn && clearConfirm) {
      if (!entries.length) clearingAll = false;
      clearAllBtn.hidden = !loaded || !entries.length || clearingAll;
      clearConfirm.hidden = !loaded || !entries.length || !clearingAll;
    }
    if (loaded) $('#history-load-status').textContent = `Showing ${view.matches.length} of ${entries.length} saved scans`;
    $('#history-list').innerHTML = view.matches.map(entry => {
      const href = repoLink(entry.repository.url), band = entry.score >= 75 ? 'strong' : entry.score >= 50 ? 'reasonable' : entry.score >= 25 ? 'limited' : 'unprepared';
      return `<article class="history-card" data-history-id="${escape(entry.id)}"><div class="history-card-heading"><div class="history-repo"><span class="history-visibility">${entry.repository.private ? 'Private' : 'Public'} repository</span><h3>${href ? `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(entry.repository.fullName)}</a>` : escape(entry.repository.fullName)}</h3><p>${escape(entry.repository.branch)} · <code>${escape(entry.repository.sha.slice(0, 7))}</code></p></div><div class="history-score ${band}"><strong aria-label="${entry.score} out of 100">${entry.score}<span>/100</span></strong><span>${escape(entry.band)}</span>${entry.provisional ? '<small>Provisional</small>' : ''}</div></div><div class="history-card-meta"><span>${escape(historyRubricLabel(entry))}</span><time datetime="${escape(entry.scannedAt)}">${escape(scanTime(entry.scannedAt))}</time><span class="history-review ${escape(entry.reviewState)}">${escape(labels[entry.reviewState] || entry.reviewState)}</span></div><div class="history-actions"><a href="api/history/${encodeURIComponent(entry.id)}.html" download>Download HTML</a>${pending === entry.id ? `<div class="history-confirm"><span>Remove this saved report?</span><button type="button" data-history-confirm="${escape(entry.id)}" ${deleting ? 'disabled' : ''}>${deleting ? 'Removing…' : 'Remove report'}</button><button type="button" data-history-cancel ${deleting ? 'disabled' : ''}>Keep report</button></div>` : `<button type="button" class="text-button" data-history-remove="${escape(entry.id)}" ${deleting ? 'disabled' : ''}>Remove</button>`}</div></article>`;
    }).join('');
  }
  async function load() {
    const current = ++generation; controls(true); $('#history-load-status').textContent = 'Loading saved reports…'; error('');
    try {
      const result = await api('history');
      if (current !== generation || !visible) return;
      entries = result.entries; skipped = result.skipped; loaded = true;
      if (!entries.some(entry => entry.id === pending)) pending = '';
      render();
    } catch (e) {
      if (current === generation && visible) { error(e.message); $('#history-load-status').textContent = loaded ? 'Could not refresh history. Previously loaded scans are shown.' : 'History is unavailable. Select Refresh history to try again.'; }
    } finally { if (current === generation) controls(false); }
  }
  function setVisible(value) {
    visible = value; screen.hidden = !value; $('#audit-view').hidden = value;
    for (const button of document.querySelectorAll('[data-history-open]')) button.setAttribute('aria-pressed', String(value));
  }
  for (const button of document.querySelectorAll('[data-history-open]')) button.addEventListener('click', () => {
    if (!visible) { auditScroll = { x: scrollX, y: scrollY }; returnFocus = button.id; }
    pending = ''; setVisible(true); $('#history-title').focus({ preventScroll: true }); screen.scrollIntoView({ block: 'start', behavior: 'instant' }); load();
  });
  $('#history-back').addEventListener('click', () => {
    setVisible(false); generation++; pending = ''; clearingAll = false; controls(false);
    document.getElementById(returnFocus)?.focus({ preventScroll: true });
    scrollTo({ left: auditScroll.x, top: auditScroll.y, behavior: 'instant' });
  });
  $('#history-reload').addEventListener('click', load);
  $('#history-clear-all')?.addEventListener('click', () => { if (deleting) return; pending = ''; clearingAll = true; render(); $('#history-clear-confirm-yes')?.focus({ preventScroll: true }); });
  $('#history-clear-confirm-no')?.addEventListener('click', () => { clearingAll = false; render(); $('#history-clear-all')?.focus({ preventScroll: true }); });
  $('#history-clear-confirm-yes')?.addEventListener('click', async () => {
    if (deleting) return;
    deleting = true; generation++; controls(false); render(); error('');
    try {
      await api('history/clear', {}); entries = []; pending = ''; clearingAll = false;
      render(); await onChange(); if (visible) await load();
    } catch (e) { error(e.message); }
    finally { deleting = false; controls(false); if (visible) { render(); $('#history-reload').focus({ preventScroll: true }); } }
  });
  let searchTimer;
  $('#history-search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { pending = ''; render(); }, 150); });
  for (const id of ['history-review', 'history-sort']) $(`#${id}`).addEventListener('change', () => { pending = ''; render(); });
  $('#history-clear').addEventListener('click', () => { $('#history-search').value = ''; $('#history-review').value = 'all'; pending = ''; render(); $('#history-search').focus({ preventScroll: true }); });
  $('#history-list').addEventListener('click', async event => {
    if (deleting) return;
    const button = event.target.closest('button'); if (!button) return;
    if (button.hasAttribute('data-history-remove')) { pending = button.dataset.historyRemove; render(); $('[data-history-confirm]')?.focus({ preventScroll: true }); return; }
    if (button.hasAttribute('data-history-cancel')) { const id = pending; pending = ''; render(); [...document.querySelectorAll('[data-history-remove]')].find(el => el.dataset.historyRemove === id)?.focus({ preventScroll: true }); return; }
    if (!button.hasAttribute('data-history-confirm')) return;
    deleting = true; generation++; controls(false); render(); error('');
    try {
      const id = button.dataset.historyConfirm;
      await api('history/remove', { id }); entries = entries.filter(entry => entry.id !== id); pending = '';
      render(); await onChange(); if (visible) await load();
    } catch (e) { error(e.message); }
    finally { deleting = false; controls(false); if (visible) { render(); $('#history-reload').focus({ preventScroll: true }); } }
  });
  return {
    snapshot: () => ({ visible, ...filters(), auditScroll, returnFocus }),
    async restore() { if (initialView?.visible) { setVisible(true); await load(); } },
    update(state) {
      const item = state.history || { state: 'idle' }, key = JSON.stringify(item);
      const message = item.state === 'saving' ? 'Saving this report to History…' : item.state === 'saved' ? 'Saved to History on this device.' : item.state === 'skipped' ? (item.message || 'Not saved to History.') : item.state === 'failed' ? item.error : item.state === 'removed' ? 'Saved copy removed from History. You can still download the current report.' : '';
      $('#history-save-status').textContent = message; $('#history-save-status').hidden = !message;
      $('#history-save-status').classList.toggle('history-save-failed', item.state === 'failed');
      const busy = ['inspecting', 'reviewing'].includes(state.phase) || item.state === 'saving';
      $('#history-active').hidden = !busy && item.state !== 'failed';
      $('#history-active').textContent = item.state === 'failed' ? item.error : item.state === 'saving' ? 'Saving the current audit. It will appear here shortly.' : state.phase === 'reviewing' ? 'Your current audit is being reviewed by AI. It will save here when finished.' : 'Your current audit is inspecting the repository. You can browse saved reports while it runs.';
      if (key !== revision) { revision = key; if (visible && !deleting && ['saved', 'failed', 'removed'].includes(item.state)) load(); }
    },
  };
}
