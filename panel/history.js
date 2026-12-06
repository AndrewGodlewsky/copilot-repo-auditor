const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const labels = { complete: 'Complete', incomplete: 'Incomplete', failed: 'Failed', cancelled: 'Cancelled', 'not-run': 'Not run' };
function repoLink(value) { try { const u = new URL(value); return u.protocol === 'https:' && u.hostname === 'github.com' && !u.username && !u.password ? u.href : ''; } catch { return ''; } }

export function setupHistory({ api, onChange }) {
  const dialog = $('#history-dialog'); let entries = [], pending = '', deleting = false, generation = 0, revision = '';
  const error = message => { $('#history-error').textContent = message; $('#history-error').hidden = !message; };
  function render() {
    $('#history-empty').hidden = entries.length > 0;
    $('#history-table-wrap').hidden = entries.length === 0;
    $('#history-list').innerHTML = entries.map(entry => {
      const href = repoLink(entry.repository.url);
      return `<tr data-history-id="${escape(entry.id)}"><td class="history-repo">${href ? `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(entry.repository.fullName)}</a>` : `<strong>${escape(entry.repository.fullName)}</strong>`}<small>${escape(entry.repository.branch)} · <code>${escape(entry.repository.sha.slice(0, 7))}</code></small><small>${entry.repository.private ? 'Private' : 'Public'} repository</small></td><td class="history-score"><strong>${escape(entry.score)}<span>/100</span></strong><small>${escape(entry.band)}</small>${entry.provisional ? '<small class="history-provisional">Provisional</small>' : ''}</td><td><time datetime="${escape(entry.scannedAt)}" title="${escape(entry.scannedAt)}">${escape(new Date(entry.scannedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }))}</time><small>AI review: ${escape(labels[entry.reviewState] || entry.reviewState)}</small></td><td class="history-actions"><a href="api/history/${encodeURIComponent(entry.id)}.html" download>Download HTML</a>${pending === entry.id ? `<div class="history-confirm"><span>Remove this saved report?</span><button type="button" data-history-confirm="${escape(entry.id)}" ${deleting ? 'disabled' : ''}>${deleting ? 'Removing…' : 'Remove report'}</button><button type="button" data-history-cancel ${deleting ? 'disabled' : ''}>Keep report</button></div>` : `<button type="button" class="text-button" data-history-remove="${escape(entry.id)}">Remove</button>`}</td></tr>`;
    }).join('');
  }
  async function load() {
    const current = ++generation; $('#history-reload').disabled = true; $('#history-load-status').textContent = 'Loading saved reports…'; error('');
    try {
      const result = await api('history');
      if (current !== generation || !dialog.open) return;
      entries = result.entries;
      $('#history-warning').textContent = result.skipped ? `${result.skipped} saved report(s) could not be read. Other history remains available. Check the local history folder for damaged or incomplete files.` : '';
      $('#history-warning').hidden = !result.skipped;
      $('#history-load-status').textContent = `${entries.length} saved ${entries.length === 1 ? 'scan' : 'scans'} · Newest first`;
      if (!entries.some(entry => entry.id === pending)) pending = '';
      render();
    } catch (e) {
      if (current === generation && dialog.open) { error(e.message); $('#history-load-status').textContent = 'History is unavailable. Your current report is still available.'; $('#history-empty').hidden = true; }
    } finally { if (current === generation) $('#history-reload').disabled = deleting; }
  }
  for (const button of document.querySelectorAll('[data-history-open]')) button.addEventListener('click', () => { pending = ''; dialog.showModal(); load(); });
  $('#history-reload').addEventListener('click', load);
  dialog.addEventListener('close', () => { generation++; });
  $('#history-list').addEventListener('click', async event => {
    if (deleting) return;
    const button = event.target.closest('button'); if (!button) return;
    if (button.hasAttribute('data-history-remove')) { pending = button.dataset.historyRemove; render(); $('[data-history-confirm]')?.focus({ preventScroll: true }); return; }
    if (button.hasAttribute('data-history-cancel')) { const id = pending; pending = ''; render(); [...document.querySelectorAll('[data-history-remove]')].find(el => el.dataset.historyRemove === id)?.focus({ preventScroll: true }); return; }
    if (!button.hasAttribute('data-history-confirm')) return;
    deleting = true; $('#history-reload').disabled = true; render(); error('');
    try {
      await api('history/remove', { id: button.dataset.historyConfirm }); pending = '';
      await onChange();
      if (dialog.open) { await load(); $('#history-reload').focus({ preventScroll: true }); }
    } catch (e) { if (dialog.open) error(e.message); }
    finally { deleting = false; $('#history-reload').disabled = false; if (dialog.open) render(); }
  });
  return {
    update(state) {
      const item = state.history || { state: 'idle' }, key = JSON.stringify(item);
      const message = item.state === 'saving' ? 'Saving this report to History…' : item.state === 'saved' ? 'Saved to History on this device.' : item.state === 'failed' ? item.error : item.state === 'removed' ? 'Saved copy removed from History. You can still download the current report.' : '';
      $('#history-save-status').textContent = message; $('#history-save-status').hidden = !message;
      $('#history-save-status').classList.toggle('history-save-failed', item.state === 'failed');
      if (key !== revision) { revision = key; if (dialog.open && !deleting) load(); }
    },
  };
}
