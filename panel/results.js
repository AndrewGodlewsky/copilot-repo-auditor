import { findingGroups, coverageHtml } from './report-view.mjs';

export function renderFindings(report, preferences, escape, evidence) {
  const groups = findingGroups(report);
  const cards = (items, label, actionable = false) => items.map((f, i) => `<details class="finding" data-view-key="finding:${escape(f.id)}" ${preferences.findingDetails === 'expanded' || preferences.findingDetails === 'first-two' && i < 2 ? 'open' : ''}><summary><span class="finding-title">${escape(f.title)}</span><span class="badge ${f.status === 'Blocked' ? 'blocked' : f.status === 'Ready' ? 'ready' : f.status === 'Unknown' ? 'unknown' : 'needs-attention'}">${f.status === 'Blocked' ? 'Failing check' : label}</span></summary><div class="finding-body"><div class="source">${escape(f.source)}</div><p>${escape(f.detail)}</p><p class="next-step"><strong>${label === 'Needs evidence' ? 'Evidence to collect' : 'Next step'}</strong>${escape(f.action)}</p>${evidence(f)}${actionable ? `<div class="finding-actions"><button type="button" class="copy-prompt-button" data-copy-finding="${escape(f.id)}">Copy prompt for Copilot</button></div>` : ''}</div></details>`).join('');
  return `<div class="section-title"><h2>Recommended changes</h2><span>${groups.improvements.length} improvements</span></div><p class="breakdown-intro">Start with these supported improvements. Open a finding for the reason, next step, and source evidence.</p>
    <div class="finding-improvements">${cards(groups.improvements, 'Improve', true) || '<p class="results-empty">No additional recommendations were returned. Review unmet and unassessed checks in the score breakdown.</p>'}</div>
    ${groups.strengths.length ? `<details class="results-group" data-view-key="results:strengths"><summary>What is working <span>${groups.strengths.length}</span></summary><p>Strengths supported by the inspected evidence.</p>${cards(groups.strengths, 'Strength')}</details>` : ''}
    ${groups.gaps.length ? `<details class="results-group" data-view-key="results:gaps"><summary>Needs more evidence <span>${groups.gaps.length}</span></summary><p>These are unanswered questions, not confirmed defects. The audit needs more information to judge them.</p>${cards(groups.gaps, 'Needs evidence')}</details>` : ''}
    <p class="help">See <button type="button" class="text-button" data-tab="limits">Audit coverage</button> for what was sampled and what could not be checked.</p>`;
}

export function renderCoverage(report, escape) {
  return `<section class="coverage"><h2>Audit coverage</h2>${coverageHtml(report, escape)}<p class="help">Rubric ${escape(report.rubricVersion)}. The score is a preparation rating, not a certification of production safety.</p></section>`;
}
