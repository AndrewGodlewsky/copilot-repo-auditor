const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const labels = { complete: 'AI review complete', incomplete: 'AI review incomplete', failed: 'AI review failed', cancelled: 'AI review cancelled', 'not-run': 'File inspection only' };
const scanTime = value => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown date';
function repoLink(value) { try { const u = new URL(value); return u.protocol === 'https:' && u.hostname.includes('.') && !/^\d+(?:\.\d+){3}$/.test(u.hostname) && !u.username && !u.password && !u.port ? u.href : ''; } catch { return ''; } }

export const historyRubricLabel = entry => entry.rubricVersion ? `Rubric ${entry.rubricVersion}` : 'Rubric not recorded';
export function historyComparison(entries) {
  const versions = new Set(entries.map(entry => entry.rubricVersion).filter(Boolean));
  return [versions.size > 1 && 'Scores from different rubric versions are not directly comparable; score sorting uses the saved numbers without normalizing them.', entries.some(entry => !entry.rubricVersion) && 'Some saved scans have no recorded rubric version. Their scores cannot be compared reliably with other scans.'].filter(Boolean).join(' ');
}

export function compareReports(older, newer) {
  const beforeScore = older?.score?.value ?? 0, afterScore = newer?.score?.value ?? 0;
  const scoreDelta = afterScore - beforeScore;
  const rubricBefore = older?.rubricVersion || older?.score?.version || '';
  const rubricAfter = newer?.rubricVersion || newer?.score?.version || '';
  const rubricMismatch = Boolean(rubricBefore && rubricAfter && rubricBefore !== rubricAfter);
  const oldChecks = new Map((older?.score?.checks || []).map(c => [c.id, c]));
  const changedChecks = [];
  for (const nextCheck of newer?.score?.checks || []) {
    const prevCheck = oldChecks.get(nextCheck.id);
    if (!prevCheck) continue;
    if (prevCheck.status !== nextCheck.status || prevCheck.earned !== nextCheck.earned) {
      changedChecks.push({
        id: nextCheck.id,
        label: nextCheck.label,
        beforeStatus: prevCheck.status,
        afterStatus: nextCheck.status,
        beforeEarned: prevCheck.earned,
        afterEarned: nextCheck.earned,
        weight: nextCheck.weight,
        improved: nextCheck.earned > prevCheck.earned,
        regressed: nextCheck.earned < prevCheck.earned,
      });
    }
  }
  const actionable = report => (report?.findings || []).filter(f => ['Blocked', 'Needs attention'].includes(f.status));
  const keyOf = f => `${f.category || ''}|${String(f.title || '').trim().toLowerCase()}`;
  const oldMap = new Map(actionable(older).map(f => [keyOf(f), f]));
  const newMap = new Map(actionable(newer).map(f => [keyOf(f), f]));
  const resolvedFindings = [...oldMap.entries()].filter(([k]) => !newMap.has(k)).map(([, f]) => f);
  const newFindings = [...newMap.entries()].filter(([k]) => !oldMap.has(k)).map(([, f]) => f);
  return { beforeScore, afterScore, scoreDelta, rubricBefore, rubricAfter, rubricMismatch, changedChecks, resolvedFindings, newFindings };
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

export function setupHistory({ api, onChange, onViewReport, onAuditAgain, initialView }) {
  const screen = $('#history-view'); let visible = false, loaded = false, entries = [], pending = '', clearingAll = false, deleting = false, generation = 0, revision = '', skipped = 0, activeComparison = null;
  let auditScroll = initialView?.auditScroll || { x: 0, y: 0 }, returnFocus = initialView?.returnFocus || 'history-open';
  const filters = () => ({ query: $('#history-search').value, review: $('#history-review').value, sort: $('#history-sort').value });
  $('#history-search').value = typeof initialView?.query === 'string' ? initialView.query.slice(0, 256) : '';
  $('#history-review').value = initialView?.review || 'all'; if (!$('#history-review').value) $('#history-review').value = 'all';
  $('#history-sort').value = initialView?.sort || 'newest'; if (!$('#history-sort').value) $('#history-sort').value = 'newest';
  const error = message => { $('#history-error').textContent = message; $('#history-error').hidden = !message; };
  const controls = loading => { $('#history-reload').disabled = loading || deleting; for (const id of ['history-search', 'history-review', 'history-sort', 'history-clear', 'history-clear-all', 'history-clear-confirm-yes', 'history-clear-confirm-no']) { const el = $(`#${id}`); if (el) el.disabled = deleting; } $('#history-list').setAttribute('aria-busy', String(loading || deleting)); };
  const statusText = { pass: 'Met', partial: 'Partially met', fail: 'Not met', unknown: 'Not assessed' };

  function renderComparison() {
    const panel = $('#history-compare');
    if (!panel) return;
    if (!activeComparison) { panel.hidden = true; panel.replaceChildren(); return; }
    const { olderEntry, newerEntry, diff } = activeComparison;
    const sign = diff.scoreDelta > 0 ? `+${diff.scoreDelta}` : String(diff.scoreDelta);
    const cls = diff.scoreDelta > 0 ? 'up' : diff.scoreDelta < 0 ? 'down' : '';
    panel.hidden = false;
    panel.innerHTML = `<div class="history-compare-head"><div><h3>Comparison: ${escape(newerEntry.repository.fullName)}</h3><p class="help"><code>${escape(olderEntry.repository.sha.slice(0, 7))}</code> (${escape(scanTime(olderEntry.scannedAt))}) → <code>${escape(newerEntry.repository.sha.slice(0, 7))}</code> (${escape(scanTime(newerEntry.scannedAt))})</p><p class="history-compare-delta ${cls}">${escape(diff.beforeScore)} → ${escape(diff.afterScore)} (${escape(sign)})</p></div><button type="button" id="history-compare-close">Close comparison</button></div>${diff.rubricMismatch ? `<p class="history-warning">Rubric version changed (${escape(diff.rubricBefore)} → ${escape(diff.rubricAfter)}). Score differences may reflect rubric changes.</p>` : ''}${diff.changedChecks.length ? `<h4>Changed checks (${diff.changedChecks.length})</h4><table><thead><tr><th>Check</th><th>Previous</th><th>Selected</th></tr></thead><tbody>${diff.changedChecks.map(c => `<tr><td>${escape(c.label)}</td><td>${escape(statusText[c.beforeStatus] || c.beforeStatus)} (${escape(c.beforeEarned)}/${escape(c.weight)})</td><td>${escape(statusText[c.afterStatus] || c.afterStatus)} (${escape(c.afterEarned)}/${escape(c.weight)})</td></tr>`).join('')}</tbody></table>` : '<p class="help">No weighted checks changed status between these two scans.</p>'}<div class="history-compare-grid"><div><h4>Resolved findings (${diff.resolvedFindings.length})</h4>${diff.resolvedFindings.length ? `<ul>${diff.resolvedFindings.map(f => `<li>${escape(f.title)}</li>`).join('')}</ul>` : '<p class="help">None</p>'}</div><div><h4>New findings (${diff.newFindings.length})</h4>${diff.newFindings.length ? `<ul>${diff.newFindings.map(f => `<li>${escape(f.title)}</li>`).join('')}</ul>` : '<p class="help">None</p>'}</div></div>`;
  }

  function previousFor(entry, ordered) {
    if (!entry.hasReport) return null;
    const repoKey = entry.repository.fullName.toLowerCase();
    const index = ordered.findIndex(item => item.id === entry.id);
    if (index < 0) return null;
    for (let i = index + 1; i < ordered.length; i++) {
      if (ordered[i].hasReport && ordered[i].repository.fullName.toLowerCase() === repoKey) return ordered[i];
    }
    return null;
  }

  function render() {
    const view = historyView(entries, filters());
    const newestOrder = historyView(entries, { sort: 'newest' }).matches;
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
    renderComparison();
    $('#history-list').innerHTML = view.matches.map(entry => {
      const href = repoLink(entry.repository.url), band = entry.score >= 75 ? 'strong' : entry.score >= 50 ? 'reasonable' : entry.score >= 25 ? 'limited' : 'unprepared';
      const prev = previousFor(entry, newestOrder);
      return `<article class="history-card" data-history-id="${escape(entry.id)}"><div class="history-card-heading"><div class="history-repo"><span class="history-visibility">${entry.repository.private ? 'Private' : 'Public'} repository</span><h3>${href ? `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(entry.repository.fullName)}</a>` : escape(entry.repository.fullName)}</h3><p>${escape(entry.repository.branch)} · <code>${escape(entry.repository.sha.slice(0, 7))}</code></p></div><div class="history-score ${band}"><strong aria-label="${escape(entry.score)} out of 100">${escape(entry.score)}<span>/100</span></strong><span>${escape(entry.band)}</span>${entry.provisional ? '<small>Provisional</small>' : ''}</div></div><div class="history-card-meta"><span>${escape(historyRubricLabel(entry))}</span><time datetime="${escape(entry.scannedAt)}">${escape(scanTime(entry.scannedAt))}</time><span class="history-review ${escape(entry.reviewState)}">${escape(labels[entry.reviewState] || entry.reviewState)}</span></div><div class="history-actions">${entry.hasReport ? `<button type="button" class="text-button" data-history-view="${escape(entry.id)}" ${deleting ? 'disabled' : ''}>View report</button>` : ''}${href ? `<button type="button" class="text-button" data-history-rerun="${escape(entry.id)}" ${deleting ? 'disabled' : ''}>Audit again</button>` : ''}${prev ? `<button type="button" class="text-button" data-history-compare="${escape(entry.id)}" data-history-prev="${escape(prev.id)}" ${deleting ? 'disabled' : ''}>Compare with previous</button>` : ''}<a href="api/history/${encodeURIComponent(entry.id)}.html" download>HTML</a>${entry.hasReport ? `<a href="api/history/${encodeURIComponent(entry.id)}.md" download>Markdown</a><a href="api/history/${encodeURIComponent(entry.id)}.json" download>JSON</a>` : ''}${pending === entry.id ? `<div class="history-confirm"><span>Remove this saved report?</span><button type="button" data-history-confirm="${escape(entry.id)}" ${deleting ? 'disabled' : ''}>${deleting ? 'Removing…' : 'Remove report'}</button><button type="button" data-history-cancel ${deleting ? 'disabled' : ''}>Keep report</button></div>` : `<button type="button" class="text-button" data-history-remove="${escape(entry.id)}" ${deleting ? 'disabled' : ''}>Remove</button>`}</div></article>`;
    }).join('');
  }
  async function load() {
    const current = ++generation; controls(true); $('#history-load-status').textContent = 'Loading saved reports…'; error('');
    try {
      const result = await api('history');
      if (current !== generation || !visible) return;
      entries = result.entries; skipped = result.skipped; loaded = true;
      if (!entries.some(entry => entry.id === pending)) pending = '';
      if (activeComparison && (!entries.some(e => e.id === activeComparison.olderEntry.id) || !entries.some(e => e.id === activeComparison.newerEntry.id))) activeComparison = null;
      render();
    } catch (e) {
      if (current === generation && visible) { error(e.message); $('#history-load-status').textContent = loaded ? 'Could not refresh history. Previously loaded scans are shown.' : 'History is unavailable. Select Refresh history to try again.'; }
    } finally { if (current === generation) controls(false); }
  }
  function setVisible(value) {
    visible = value; screen.hidden = !value; $('#audit-view').hidden = value;
    for (const button of document.querySelectorAll('[data-history-open]')) button.setAttribute('aria-pressed', String(value));
  }
  function openHistory(triggerId = 'history-open') {
    if (!visible) { auditScroll = { x: scrollX, y: scrollY }; returnFocus = triggerId; }
    pending = ''; setVisible(true); $('#history-title').focus({ preventScroll: true }); screen.scrollIntoView({ block: 'start', behavior: 'instant' }); load();
  }
  function closeHistory() {
    setVisible(false); generation++; pending = ''; clearingAll = false; controls(false);
  }
  for (const button of document.querySelectorAll('[data-history-open]')) button.addEventListener('click', () => {
    if (visible) {
      closeHistory();
      document.getElementById(returnFocus)?.focus({ preventScroll: true });
      scrollTo({ left: auditScroll.x, top: auditScroll.y, behavior: 'instant' });
      return;
    }
    openHistory(button.id);
  });
  $('#history-back').addEventListener('click', () => {
    closeHistory();
    document.getElementById(returnFocus)?.focus({ preventScroll: true });
    scrollTo({ left: auditScroll.x, top: auditScroll.y, behavior: 'instant' });
  });
  $('#history-reload').addEventListener('click', load);
  $('#history-compare')?.addEventListener('click', event => {
    if (event.target.closest('#history-compare-close')) { activeComparison = null; renderComparison(); }
  });
  $('#history-clear-all')?.addEventListener('click', () => { if (deleting) return; pending = ''; clearingAll = true; render(); $('#history-clear-confirm-yes')?.focus({ preventScroll: true }); });
  $('#history-clear-confirm-no')?.addEventListener('click', () => { clearingAll = false; render(); $('#history-clear-all')?.focus({ preventScroll: true }); });
  $('#history-clear-confirm-yes')?.addEventListener('click', async () => {
    if (deleting) return;
    deleting = true; generation++; controls(false); render(); error('');
    try {
      await api('history/clear', {}); entries = []; pending = ''; clearingAll = false; activeComparison = null;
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
    if (button.hasAttribute('data-history-view')) {
      const id = button.dataset.historyView;
      const entry = entries.find(e => e.id === id);
      if (!entry) return;
      error('');
      try {
        const savedReport = await api(`history/${encodeURIComponent(id)}.json?view=1`);
        closeHistory();
        onViewReport?.(entry, savedReport);
      } catch (e) { error(e.message); }
      return;
    }
    if (button.hasAttribute('data-history-rerun')) {
      const entry = entries.find(e => e.id === button.dataset.historyRerun);
      if (entry?.repository?.url) { closeHistory(); onAuditAgain?.(entry.repository.url); }
      return;
    }
    if (button.hasAttribute('data-history-compare')) {
      const newerEntry = entries.find(e => e.id === button.dataset.historyCompare);
      const olderEntry = entries.find(e => e.id === button.dataset.historyPrev);
      if (!newerEntry || !olderEntry) return;
      error('');
      try {
        const [olderReport, newerReport] = await Promise.all([
          api(`history/${encodeURIComponent(olderEntry.id)}.json?view=1`),
          api(`history/${encodeURIComponent(newerEntry.id)}.json?view=1`),
        ]);
        activeComparison = { olderEntry, newerEntry, diff: compareReports(olderReport, newerReport) };
        renderComparison();
        $('#history-compare')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      } catch (e) { error(e.message); }
      return;
    }
    if (button.hasAttribute('data-history-remove')) { pending = button.dataset.historyRemove; render(); $('[data-history-confirm]')?.focus({ preventScroll: true }); return; }
    if (button.hasAttribute('data-history-cancel')) { const id = pending; pending = ''; render(); [...document.querySelectorAll('[data-history-remove]')].find(el => el.dataset.historyRemove === id)?.focus({ preventScroll: true }); return; }
    if (!button.hasAttribute('data-history-confirm')) return;
    deleting = true; generation++; controls(false); render(); error('');
    const id = button.dataset.historyConfirm;
    const beforeMatches = historyView(entries, filters()).matches;
    const removedIdx = beforeMatches.findIndex(entry => entry.id === id);
    let removeFailed = false;
    try {
      await api('history/remove', { id }); entries = entries.filter(entry => entry.id !== id); pending = '';
      if (activeComparison && (activeComparison.olderEntry.id === id || activeComparison.newerEntry.id === id)) activeComparison = null;
      render(); await onChange(); if (visible) await load();
    } catch (e) { removeFailed = true; error(e.message); }
    finally {
      deleting = false; controls(false);
      if (visible) {
        render();
        if (removeFailed) {
          [...document.querySelectorAll('[data-history-confirm]')].find(el => el.dataset.historyConfirm === id)?.focus({ preventScroll: true });
        } else {
          const nextMatches = historyView(entries, filters()).matches;
          const nextEntry = nextMatches[Math.min(Math.max(0, removedIdx), nextMatches.length - 1)];
          const nextBtn = nextEntry ? [...document.querySelectorAll('[data-history-remove]')].find(el => el.dataset.historyRemove === nextEntry.id) : null;
          (nextBtn || $('#history-title'))?.focus({ preventScroll: true });
        }
      }
    }
  });
  return {
    open: openHistory,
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
