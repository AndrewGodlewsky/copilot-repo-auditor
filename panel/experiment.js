import { preferredModels } from './preferences.mjs';
import { modelOptions } from './settings.js';
import { captureDetails, restoreDetails } from './page-refresh.js';
const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const labels = { A: 'Full current guidance', B: 'Domain guidance', C: 'Minimal root only' };
export function setupExperiment({ api, refresh, error }) {
  let key = '', modelsAvailable = false;
  $('#experiment-form').addEventListener('submit', async event => {
    event.preventDefault(); error('');
    try { await api('experiment', { url: $('#repo-url').value.trim(), model: $('#experiment-model').value, judgeModel: $('#judge-model').value, image: $('#experiment-image').value.trim(), execute: true }); await refresh(); } catch (e) { error(e.message); }
  });
  $('#experiment-demo').addEventListener('click', async () => { try { await api('experiment-demo', {}); await refresh(); $('#experiment-report').scrollIntoView({ block: 'start' }); } catch (e) { error(e.message); } });
  return {
    setModels(models, preferences) {
      modelsAvailable = models.length > 1;
      const selected = preferredModels(preferences, models);
      modelOptions($('#experiment-model'), models, selected.actor); modelOptions($('#judge-model'), models, selected.judge);
      for (const id of ['experiment-model', 'judge-model']) $(`#${id}`).disabled = !modelsAvailable;
      $('#experiment-image').value = preferences.dockerImage;
      $('#experiment-run').disabled = !modelsAvailable;
      $('#experiment-help').textContent = !modelsAvailable ? 'Two different available Copilot models are required for independent judging.' : [selected.actor, selected.judge].some(id => !models.some(m => m.id === id)) ? 'A saved model is unavailable. Select an available model for this run or update Settings.' : 'Saved defaults are selected. You can override them for this experiment.';
    },
    render(state, busy, keepDetails = false) {
      $('#experiment-run').disabled = busy || !modelsAvailable; $('#experiment-demo').disabled = busy;
      const r = state.experiment, next = JSON.stringify(r); if (next === key) return; key = next;
      const element = $('#experiment-report'); element.hidden = !r; if (!r) { element.replaceChildren(); return; }
      const details = keepDetails ? captureDetails(element) : {};
      const table = r.decision?.table || [], selected = r.decision?.selected;
      const claims = r.inventory.flatMap(f => f.claims), counts = ['restates-code', 'enforceable', 'judgment'].map(kind => claims.filter(c => c.kind === kind).length);
      element.innerHTML = `${r.demo ? '<div class="demo-banner"><strong>Synthetic experiment.</strong> Illustrative scores and exposure records; no real trials produced these numbers.</div>' : ''}<div class="report-header"><div><h2>Context experiment</h2><p class="repo-meta">${escape(r.repository?.fullName || 'Preparing repository')} · ${escape(r.state)} · ${escape(r.stage)}</p></div><div class="exports"><a href="api/experiment.md" download>Report</a><a href="api/experiment.json" download>Evidence &amp; transcripts</a>${r.patchAvailable ? '<a href="api/experiment.patch" download>Proposed patch</a>' : ''}</div></div>
        <div class="experiment-verdict"><span class="source">${selected ? 'Preregistered decision' : 'Evidence collection'}</span><h3>${selected ? `Keep ${escape(labels[selected])}` : 'No pruning decision yet'}</h3><p>${escape(r.decision?.reason || r.error || 'The plan, controls, and all trials must complete before any pruning patch is offered.')}</p></div>
        <div class="section-title"><h3>Blinded task scorecard</h3><span>Task performance · 0–10</span></div>
        <div class="table-scroll"><table class="category-table experiment-table"><thead><tr><th>Condition</th><th>Text bytes</th><th>Replicate scores</th><th>Median</th></tr></thead><tbody>${table.map(row => `<tr class="${row.condition === selected ? 'selected-condition' : ''}"><td><strong>${row.condition}</strong> ${escape(labels[row.condition])}${row.condition === selected ? '<small>Selected by the fixed prune rule</small>' : ''}</td><td>${row.bytes.toLocaleString()}</td><td>${escape(row.scores.join(' · '))}</td><td><strong>${row.median ?? '—'}</strong></td></tr>`).join('') || `<tr><td colspan="4">${r.trials.length} trial results collected. Scores appear after blind judging.</td></tr>`}</tbody></table></div>
        <p class="help">${escape(r.pruneRule)} These task scores are separate from the repository's 0–100 readiness rating.</p>
        ${(r.taskScorecards || []).map(t => `<p class="experiment-task"><strong>${escape(t.description)}</strong><span>${t.conditions.map(c => `${c.condition}: ${c.median}`).join(' · ')}</span></p>`).join('')}
        <div class="facts"><div class="fact"><strong>${counts[0]}</strong><span>Claims that restate code</span></div><div class="fact"><strong>${counts[1]}</strong><span>Mechanically enforceable claims</span></div><div class="fact"><strong>${counts[2]}</strong><span>Judgment calls</span></div></div>
        <details class="experiment-detail" data-view-key="experiment-inventory"><summary>File inventory and claim classifications (${r.inventory.length} files)</summary>${r.inventory.map(f => `<h3>${escape(f.path)} <small>${f.bytes.toLocaleString()} bytes</small></h3><ul>${f.claims.map(c => `<li><strong>${escape(c.kind)}</strong> · ${escape(c.claim)}</li>`).join('')}</ul>`).join('')}</details>
        <div class="section-title"><h3>What reached the agent</h3><span>Across all trials</span></div>
        <div class="table-scroll"><table class="category-table"><thead><tr><th>File</th><th>File-read trials</th><th>Injected-context trials</th></tr></thead><tbody>${(r.exposure || []).map(f => `<tr><td>${escape(f.path)}${!f.openedIn.length && !f.injectedIn.length ? '<small>Never exposed in these trials</small>' : ''}</td><td>${f.openedIn.length}</td><td>${f.injectedIn.length}</td></tr>`).join('') || '<tr><td colspan="3">Exposure records will be summarized after the trials.</td></tr>'}</tbody></table></div>
        <p class="help">Zero file reads does not mean zero exposure. Root instructions can enter the system context directly. The JSON export includes the exposure ledger and transcripts.</p>
        <details class="experiment-detail" data-view-key="experiment-limits"><summary>Experiment controls and limits</summary><p>Actor: ${escape(r.registration?.actorModel || 'Pending')}. Judge: ${escape(r.registration?.judgeModel || 'Pending')}. Preregistration: <code>${escape(r.registrationHash || 'Pending')}</code>.</p><ul>${r.limitations.map(l => `<li>${escape(l)}</li>`).join('')}</ul>${r.regressions ? `<p>Regression checks: ${escape(r.regressions.reason)}</p>` : ''}<p>${r.patchAvailable ? 'The proposed patch passed its recorded validation commands. Review it before applying. Trial task implementations are excluded.' : 'No validated patch is available for download.'}</p></details>`;
      restoreDetails(details, element);
    },
  };
}
