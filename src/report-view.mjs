export function findingGroups(report) {
  return {
    improvements: report.findings.filter(f => ['Blocked', 'Needs attention'].includes(f.status)).sort((a, b) => Number(b.status === 'Blocked') - Number(a.status === 'Blocked')),
    strengths: report.findings.filter(f => f.status === 'Ready'),
    gaps: report.findings.filter(f => f.status === 'Unknown' && f.source === 'Copilot assessment'),
  };
}

export function scoreCalculation(score) {
  const base = score.baseEarned ?? score.checks.reduce((total, check) => total + check.earned, 0);
  const deductions = score.deductionTotal ?? 0;
  const beforeLimit = Math.max(0, base - deductions);
  return { base, deductions, beforeLimit, ceiling: score.ceiling ?? 100, reduction: score.ceilingReduction ?? 0 };
}

export function deductionExplanation(deduction) {
  return `Severity: ${deduction.severity} points; existing loss credited: ${deduction.offset} points; extra deduction: ${deduction.amount} points. ${deduction.attribution === 'unclear' ? 'Attribution is unresolved, so no extra deduction is applied.' : deduction.capped ? 'The 20-point total deduction cap reduces this extra deduction.' : deduction.amount === 0 && deduction.offset >= deduction.severity ? 'Existing positive-check losses already cover this severity; no points are deducted again.' : 'Existing positive-check losses are credited to avoid charging twice for the same cause.'}`;
}

export function scoreAdjustmentsHtml(report, escape, evidence) {
  const score = report.score;
  if (score.baseEarned === undefined && !score.riskChecks) return '';
  const calculation = scoreCalculation(score), deductions = score.deductions || [], limits = score.limits || [];
  const riskLabels = { observed: 'Observed', 'not-observed': 'Not observed in the sample', unknown: 'Needs evidence' };
  return `<div class="score-adjustments"><h3>How the final score is calculated</h3><p class="score-calculation"><strong>${escape(calculation.base)} base points</strong> − ${escape(calculation.deductions)} extra deductions = ${escape(calculation.beforeLimit)} before readiness limits${calculation.deductions > calculation.base ? ' (floored at zero)' : ''}.${calculation.ceiling < 100 ? ` Maximum ${escape(calculation.ceiling)}; ${escape(calculation.reduction)} point reduction.` : ' No readiness limit applied.'} <strong>Final score: ${escape(score.value)}/100</strong> (rounded).</p><p class="score-adjustment-note">Category totals below show base points. Extra deductions total at most 20 points. Only the strictest supported readiness limit applies after deductions; unknown risks do not reduce the score.</p>
    ${deductions.length ? `<h3>Supported concerns</h3>${deductions.map(d => `<article class="score-adjustment"><h4>${escape(d.label)}</h4><p class="score-adjustment-math">${escape(deductionExplanation(d))}</p><p>${escape(d.reason)}</p>${evidence(d.evidence || [])}<p class="next-step"><strong>Next step</strong>Correct the cited active guidance or validation path, then run a new audit.</p></article>`).join('')}` : '<p class="score-adjustment-note">No supported concern adds a deduction in the inspected evidence.</p>'}
    ${limits.length ? `<h3>Readiness limits</h3>${limits.map(limit => `<article class="score-adjustment"><h4>${escape(limit.label)} · maximum ${escape(limit.maximum)}</h4><p>${escape(limit.reason)}</p>${evidence(limit.evidence || [])}</article>`).join('')}<p class="score-adjustment-note">The strictest limit is ${escape(calculation.ceiling)}. It reduces the score by ${escape(calculation.reduction)} points after deductions.</p>` : ''}
    ${score.riskChecks?.length ? `<details class="risk-review" data-view-key="score:risks"><summary>Risk review · ${escape(score.riskUnknownCount ?? score.riskChecks.filter(c => c.status === 'unknown').length)} unresolved of ${escape(score.riskChecks.length)} questions</summary><p class="score-adjustment-note">These questions assess harmful guidance and critical blockers separately from weighted points. Not observed means no supported occurrence in this sample; it is not proof of absence.</p>${score.riskChecks.map(risk => `<article class="score-adjustment"><h4>${escape(risk.label)}</h4><p class="source">${escape(riskLabels[risk.status] || 'Needs evidence')}${risk.status === 'unknown' ? ` · ${risk.reviewed ? 'Reviewed; evidence insufficient' : 'AI answer missing'}` : ''}</p><p>${escape(risk.reason)}</p>${risk.scope ? `<p>Scope: ${escape(risk.scope)}</p>` : ''}${risk.status === 'observed' ? `<p>Attribution: ${escape(risk.attribution)}. ${escape(risk.attributionReason || '')}</p>` : ''}${evidence([...(risk.evidence || []), ...(risk.corroboration || [])])}</article>`).join('')}</details>` : ''}</div>`;
}

export function coverageHtml(report, escape) {
  const c = report.coverage, ai = report.review?.fileCoverage;
  const number = value => Number.isInteger(value) ? value.toLocaleString('en-US') : 'Not recorded';
  const row = cells => `<tr>${cells.map(cell => `<td>${escape(cell)}</td>`).join('')}</tr>`;
  const table = (headings, rows) => `<div class="table-scroll"><table class="category-table"><thead><tr>${headings.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  return `<p class="coverage-intro">This is a sample of repository evidence. The score describes what the audit could establish from that sample.</p>
    <div class="facts"><div class="fact"><strong>${number(c.eligibleFiles)}</strong><span>Relevant files discovered</span></div><div class="fact"><strong>${number(c.filesRead)}</strong><span>Files inspected</span></div><div class="fact"><strong>${number(ai?.length ?? report.review.filesSent)}</strong><span>File excerpts supplied to AI</span></div></div>
    <p class="coverage-summary">${c.depth === 'deep' ? 'Deep' : c.depth === 'standard' ? 'Standard' : 'Saved'} inspection: up to ${number(c.limit)} files. ${number(c.notSelected)} eligible files were outside the sample. ${c.treeComplete ? 'The observed file tree is complete.' : '<strong>The file tree is partial; more files may exist.</strong>'} Files discovered means relevant readable-size candidates in the observed tree, not every file in the repository.</p>
    ${c.stoppedReason ? `<p class="error">${escape(c.stoppedReason)}</p>` : ''}
    ${c.groups?.length ? `<h3>Where the sample came from</h3>${table(['Evidence', 'Discovered', 'Inspected'], c.groups.filter(g => g.eligible).map(g => row([g.label, number(g.eligible), number(g.read)])))}` : '<p class="help">This older report does not include a sampling breakdown. Run a new audit to collect it.</p>'}
    <h3>For a large repository</h3><p>Choose Deep in Audit options to inspect up to 180 files. Standard inspects up to 60. Sampling spreads files across evidence types and folders; source files inside packages are eligible. Deep broadens file inspection, while AI receives up to 60 representative excerpts within a 45,000-character content budget. Neither mode is a whole-repository review.</p>
    <p>GitHub requests and AI context need bounds to keep the audit responsive. Files over 128 KiB, binary files, symlinks, common vendor/build folders, and recognizable credential paths are excluded. Readable files retain up to 8,000 characters for inspection; AI excerpts can be shorter. ${number(c.oversizedFiles)} relevant files exceeded the size limit. GitHub CLI sign-in is recommended for larger scans. If GitHub denies reads or reaches a rate limit, queued reads stop and the report remains partial.</p>
    <p>The audit does not run your tests, measure historical flakiness, or verify required branch rules. Those need execution results or settings that this audit does not collect. Missing evidence is not a confirmed defect.</p>
    <details class="coverage-files" data-view-key="coverage:files"><summary>Files inspected (${number(c.filesRead)})</summary>${c.inspectedFiles?.length ? table(['File', 'Inspection excerpt', 'AI excerpt'], c.inspectedFiles.map(file => { const sent = ai?.find(f => f.path === file.path); return row([file.path, `${number(file.chars)} characters${file.truncated ? ' (truncated)' : ''}`, sent ? `${number(sent.chars)} characters${sent.truncated ? ' (truncated)' : ''}` : ai ? 'Not selected for AI' : 'Not supplied or not recorded']); })) : '<p>No file detail was recorded.</p>'}</details>
    ${c.skipped?.length ? `<details class="coverage-files" data-view-key="coverage:skipped"><summary>Files that could not be read (${c.skipped.length})</summary><ul>${c.skipped.map(f => `<li>${escape(f.path)}: ${escape(f.reason)}</li>`).join('')}</ul></details>` : ''}
    <details class="coverage-files" data-view-key="coverage:limits"><summary>Other inspection limits</summary><ul>${report.limitations.map(l => `<li>${escape(l)}</li>`).join('')}</ul></details>`;
}

export function copilotFindingPrompt(report, finding) {
  const repo = report?.repository?.fullName || 'this repository';
  const sha = String(report?.repository?.sha || '').slice(0, 7);
  const files = (finding?.evidence || []).filter(e => e?.path).slice(0, 6).map(e => `- ${e.path}${e.line ? `:${e.line}` : ''}`);
  return [
    `Help improve AI development readiness for ${repo}${sha ? ` (commit ${sha})` : ''}.`,
    '',
    `Finding: ${finding.title} (${finding.status})`,
    `Why it matters: ${finding.detail}`,
    `Recommended next step: ${finding.action}`,
    ...(files.length ? ['Evidence:', ...files] : []),
    '',
    'Please inspect the cited files first, confirm the current behavior in this repository, and propose a minimal, verified fix.',
  ].join('\n');
}

export function copilotTopFixesPrompt(report, limit = 3) {
  const rank = f => f.status === 'Blocked' ? 0 : f.source === 'Copilot assessment' ? 1 : 2;
  const items = (report?.findings || []).filter(f => ['Blocked', 'Needs attention'].includes(f.status)).sort((a, b) => rank(a) - rank(b)).slice(0, limit);
  if (!items.length) return '';
  const repo = report?.repository?.fullName || 'this repository';
  const sha = String(report?.repository?.sha || '').slice(0, 7);
  const scoreText = report?.score ? ` (current score: ${report.score.value}/100, ${report.score.band?.label || ''})` : '';
  const lines = [
    `Help address the top AI development readiness improvements for ${repo}${sha ? ` at commit ${sha}` : ''}${scoreText}.`,
    '',
  ];
  items.forEach((f, idx) => {
    const cites = (f.evidence || []).filter(e => e?.path).slice(0, 4).map(e => `${e.path}${e.line ? `:${e.line}` : ''}`).join(', ');
    lines.push(`${idx + 1}. ${f.title} (${f.status})`);
    lines.push(`   Next step: ${f.action}`);
    if (cites) lines.push(`   Evidence: ${cites}`);
  });
  lines.push('', 'Please inspect the relevant files first and propose minimal, verified changes starting with item 1.');
  return lines.join('\n');
}

export function reportSummaryForChat(report) {
  if (!report) return null;
  const rank = f => f.status === 'Blocked' ? 0 : f.source === 'Copilot assessment' ? 1 : 2;
  const topFindings = (report.findings || [])
    .filter(f => ['Blocked', 'Needs attention'].includes(f.status))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 10)
    .map(f => ({
      id: f.id,
      category: f.category,
      status: f.status,
      source: f.source,
      title: String(f.title || '').slice(0, 200),
      action: String(f.action || '').slice(0, 400),
      evidence: (f.evidence || []).filter(e => e?.path).slice(0, 4).map(e => ({ path: e.path, ...(e.line ? { line: e.line } : {}) })),
    }));
  return {
    repository: {
      fullName: report.repository?.fullName || '',
      branch: report.repository?.branch || '',
      sha: String(report.repository?.sha || '').slice(0, 12),
      source: report.repository?.source || 'github',
      private: Boolean(report.repository?.private),
    },
    demo: Boolean(report.demo),
    capturedAt: report.capturedAt || '',
    rubricVersion: report.rubricVersion || report.score?.version || '',
    score: report.score?.value ?? null,
    band: report.score?.band?.label || '',
    provisional: Boolean(report.score?.provisional),
    hasFailingCI: Boolean(report.score?.hasFailingCI),
    deductions: (report.score?.deductions || []).slice(0, 5).map(d => ({ id: d.id, label: d.label, amount: d.amount })),
    limits: (report.score?.limits || []).slice(0, 5).map(l => ({ id: l.id, label: l.label, maximum: l.maximum })),
    reviewState: report.review?.state || 'not-run',
    topFindings,
  };
}
