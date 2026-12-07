import { REPOSITORY_URL, RELEASES, VERSION } from './releases.mjs';
import { refreshStatus } from './page-refresh.js';
import { $ } from './dom.js';
export function setupToolbar({ api, reload }) {
  $('#releases-open').textContent = `v${VERSION}`;
  $('#releases-open').setAttribute('aria-label', `Version ${VERSION}, release history`);
  const feedback = new URL(`${REPOSITORY_URL}/issues/new`);
  feedback.searchParams.set('title', '[Feedback] ');
  feedback.searchParams.set('body', `Repository Auditor v${VERSION}\n\nWhat happened, or what would you like to improve?\n\nSteps to reproduce (if applicable):\n\nExpected behavior:\n\nOptional: attach diagnostic logs from Show Logs. Review anything you share, and omit private repository details and credentials.\n`);
  $('#feedback-link').href = feedback.href;
  for (const release of RELEASES) {
    const article = document.createElement('article'), heading = document.createElement('h3'), date = document.createElement('time'), summary = document.createElement('p');
    heading.textContent = `v${release.version}${release.version === VERSION ? ' · Running' : ''}`;
    date.dateTime = release.date; date.textContent = release.date; summary.textContent = release.summary;
    article.append(heading, date, summary); $('#release-list').append(article);
  }
  for (const id of ['releases', 'how']) $(`#${id}-open`).addEventListener('click', () => $(`#${id}-dialog`).showModal());
  for (const button of document.querySelectorAll('[data-close-dialog]')) button.addEventListener('click', () => button.closest('dialog').close());
  $('#page-refresh').addEventListener('click', async event => {
    const button = $('#page-refresh'); button.disabled = true;
    try { await reload({ keyboard: event.detail === 0 }); }
    catch { button.disabled = false; refreshStatus('Could not reload while preserving your place. Try again or close and reopen the plugin.'); }
  });
  let timer, copyText = '', generation = 0;
  const logError = message => { $('#logs-error').textContent = message; $('#logs-error').hidden = !message; };
  async function loadLogs() {
    clearTimeout(timer); const current = ++generation;
    try {
      const data = await api('logs');
      if (current !== generation || !$('#logs-dialog').open) return;
      copyText = JSON.stringify(data, null, 2);
      $('#log-entries').textContent = data.entries.map(({ time, level, event, message, ...details }) => `${time}  ${level.toUpperCase()}  ${event}\n${message}${Object.keys(details).length ? `\n${JSON.stringify(details, null, 2)}` : ''}`).join('\n\n');
      $('#logs-count').textContent = `${data.entries.length} of up to ${data.limit} entries${data.dropped ? `; ${data.dropped} older entries discarded` : ''}. Times are UTC.`;
      $('#logs-copy').disabled = false; logError('');
    } catch { if (current === generation) { copyText = ''; $('#logs-copy').disabled = true; logError('Could not load current logs. Retrying while this window is open. If the canvas has stopped, close and reopen the plugin.'); } }
    finally { if (current === generation && $('#logs-dialog').open) timer = setTimeout(loadLogs, 2000); }
  }
  const count = document.createElement('p'); count.id = 'logs-count'; count.className = 'help'; $('#log-entries').before(count);
  $('#logs-open').addEventListener('click', () => { $('#logs-status').textContent = ''; $('#logs-copy').disabled = true; $('#logs-dialog').showModal(); loadLogs(); });
  $('#logs-dialog').addEventListener('close', () => { generation++; clearTimeout(timer); });
  $('#logs-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(copyText); $('#logs-status').textContent = 'Logs copied.'; }
    catch { $('#logs-status').textContent = 'Clipboard access is unavailable. Use Download JSON instead.'; }
  });
  $('#logs-clear').addEventListener('click', async () => {
    $('#logs-clear').disabled = true; generation++; clearTimeout(timer);
    try { await api('logs/clear', {}); $('#logs-status').textContent = 'Logs cleared.'; }
    catch { $('#logs-status').textContent = 'Could not clear logs. Try again.'; }
    finally { $('#logs-clear').disabled = false; if ($('#logs-dialog').open) loadLogs(); }
  });
  let reported = false;
  const clientError = () => { if (!reported) { reported = true; api('client-error', {}).catch(() => {}); } };
  window.addEventListener('error', clientError); window.addEventListener('unhandledrejection', clientError);
  return {
    updateStatus(pluginUpdate) {
      const banner = $('#update-banner');
      if (pluginUpdate?.state === 'restart-required' && pluginUpdate.installedVersion) {
        $('#releases-open').textContent = `v${VERSION} · v${pluginUpdate.installedVersion} ready`;
        $('#releases-open').setAttribute('aria-label', `Version ${VERSION}, v${pluginUpdate.installedVersion} installed, start a new Copilot session to activate`);
        if (banner) {
          banner.textContent = pluginUpdate.message || `v${pluginUpdate.installedVersion} is installed. Start a new Copilot session to activate the update.`;
          banner.hidden = false;
        }
        return;
      }
      const availableVersion = pluginUpdate?.availableVersion;
      if (availableVersion && availableVersion !== VERSION) {
        $('#releases-open').textContent = `v${VERSION} · Update available`;
        $('#releases-open').setAttribute('aria-label', `Version ${VERSION}, update v${availableVersion} available, release history`);
        if (banner) {
          banner.textContent = `Repository Auditor v${availableVersion} is available (running v${VERSION}). Click Refresh below to install it, then start a new Copilot session.`;
          banner.hidden = false;
        }
        return;
      }
      if (banner) { banner.textContent = ''; banner.hidden = true; }
    },
  };
}
