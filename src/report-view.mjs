export function findingGroups(report) {
  return {
    improvements: report.findings.filter(f => ['Blocked', 'Needs attention'].includes(f.status)).sort((a, b) => Number(b.status === 'Blocked') - Number(a.status === 'Blocked')),
    strengths: report.findings.filter(f => f.status === 'Ready'),
    gaps: report.findings.filter(f => f.status === 'Unknown' && f.source === 'Copilot assessment'),
  };
}

export function coverageHtml(report, escape) {
  const c = report.coverage, ai = report.review.fileCoverage;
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
