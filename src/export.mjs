import { assessmentLabel, assessmentReason, reviewIssueSummary, scoreUncertainty } from './assessment.mjs';
const md = value => String(value ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]).replace(/[\\`*_\[\]{}()#!|]/g, '\\$&');
export function safeLink(value) { try { const u = new URL(value); return u.protocol === 'https:' && u.hostname === 'github.com' && !u.username && !u.password ? u.href : ''; } catch { return ''; } }
export function markdownReport(report) {
  const score = report.score;
  const issues = reviewIssueSummary(report);
  const scoreLines = score ? ['## AI development readiness', '', ...(issues.rejectedCount ? [md(issues.title), '', md(issues.detail), ''] : []), `**${score.value}/100 — ${md(score.band.label)}**`, '', score.provisional ? `Provisional: ${score.unknownPoints} points are unassessed, not confirmed failures. ${md(scoreUncertainty(report))}` : 'All scoring checks assessed.', '', ...(score.hasFailingCI ? ['**CI is failing at this commit. Resolve the linked failures.**', ''] : []), 'A preparation rating, not a certification of production safety.', '', '## Score breakdown', '', ...score.checks.flatMap(c => [`- **${md(c.label)}:** ${c.earned}/${c.weight} points; ${md(c.review && c.status === 'unknown' ? assessmentLabel(report.review, c) : c.status)}. ${md(c.review && c.status === 'unknown' ? assessmentReason(report.review, c) : c.reason)}`, ...c.evidence.map(e => { const url = safeLink(e.url); return url && !report.demo ? `  - [${md(e.path)}${e.line ? `:${e.line}` : ''}](${url.replaceAll('(', '%28').replaceAll(')', '%29')})` : `  - ${md(e.path)}`; })]), ''] : [];
  const lines = ['# Repository readiness report', '', `Repository: ${md(report.repository.fullName)}`, `Commit: ${md(report.repository.sha)}`, `Captured: ${md(report.capturedAt)}`, `Rubric: ${md(report.rubricVersion)}`, '', ...(report.demo ? ['**Synthetic demo — not an audit of a real repository.**', ''] : []), ...scoreLines, '## Category observations', '', ...report.categories.map(c => `- **${md(c.name)}:** ${md(c.status)}. ${md(c.summary)}`), '', '## Findings', ''];
  for (const finding of report.findings) {
    lines.push(`### ${md(finding.title)}`, '', `${md(finding.status)} · ${md(finding.source)}`, '', md(finding.detail), '', `Next step: ${md(finding.action)}`, '');
    for (const e of finding.evidence) { const href = safeLink(e.url); lines.push(href && !report.demo ? `- [${md(e.path)}${e.line ? `:${e.line}` : ''}](${href.replaceAll('(', '%28').replaceAll(')', '%29')})` : `- ${md(e.path)}${e.line ? `:${e.line}` : ''}`); }
    lines.push('');
  }
  if (report.readiness) {
    const r = report.readiness;
    lines.push('## Detailed readiness checklist', '', md(r.note), '', `Research checked: ${md(r.researchedAt)}.`, '', '### Instruction measurements', '', '| File | Bytes | Lines | Characters | Inspection |', '| --- | ---: | ---: | ---: | --- |', ...r.instructions.map(f => `| ${md(f.path)} | ${f.bytes ?? 'Unknown'} | ${f.lines ?? 'Unknown'} | ${f.characters ?? 'Unknown'} | ${md(f.inspection)} |`), '', '### Test evidence', '', `${r.tests.filesObserved} recognized test-like code files observed; ${r.tests.filesSampled} sampled; ${r.tests.declarationMarkers} lexical declaration markers. Actual executed count: unknown.`, '', md(r.tests.note), '');
    for (const check of r.checks) {
      lines.push(`### ${md(check.group)}: ${md(check.label)}`, '', `Signal: **${md(check.observation.status)}**. ${md(check.observation.detail)}`, '', 'Quality questions:', ...check.objectives.map(o => `- ${md(o)}`), '', `Copilot: **${md(check.assessment.status === 'unknown' ? assessmentLabel(report.review, check.assessment) : check.assessment.status)}**. ${md(check.assessment.status === 'unknown' ? assessmentReason(report.review, check.assessment) : check.assessment.reason)}`, '', ...(check.assessment.action ? [`Next step: ${md(check.assessment.action)}`, ''] : []));
      for (const e of [...check.observation.evidence, ...check.assessment.evidence]) { const href = safeLink(e.url); lines.push(href && !report.demo ? `- [${md(e.path)}${e.line ? `:${e.line}` : ''}](${href.replaceAll('(', '%28').replaceAll(')', '%29')})` : `- ${md(e.path)}${e.line ? `:${e.line}` : ''}`); }
      lines.push('');
    }
  }
  if (report.contextInventory) {
    lines.push('## Agent-facing text inventory', '', report.contextInventory.complete ? 'The observed Git tree is complete.' : 'The observed Git tree is partial; this inventory may omit files.', '', '| File | Kind | Bytes | Inspection |', '| --- | --- | ---: | --- |', ...report.contextInventory.files.map(f => `| ${md(f.path)} | ${md(f.kind)} | ${f.bytes ?? 'Unknown'} | ${md(f.inspection)} |`), '', md(report.contextInventory.note), '');
  }
  lines.push('## Copilot review', '', `State: ${md(report.review.state)}`, ...(report.review.scoreTotal ? [`Responses: ${report.review.scoreReturned}/${report.review.scoreTotal} scoring checks; ${report.review.checklistReturned}/${report.review.checklistTotal} checklist items.`] : []), ...[report.review.summary, report.review.error].filter(Boolean).map(md), '');
  if (report.review.rejectedItems?.length) lines.push('### Excluded AI output', '', 'Invalid items or sections were excluded; validated results were retained. Rejection history remains here even when a follow-up repairs an assessment.', '', ...report.review.rejectedItems.map(item => `- Attempt ${item.attempt}, ${md(item.validation.section)} ${Number.isInteger(item.validation.index) ? `item ${item.validation.index + 1}` : "section"}${item.validation.criterion ? ` (${md(item.validation.criterion)})` : ''}: ${md(item.code)}. ${md(item.message)}${item.validation.invalidFields?.length ? ` Rejected fields: ${item.validation.invalidFields.map(md).join(', ')}.` : ''}`), '');
  lines.push('## Inspection limits', '', ...report.limitations.map(l => `- ${md(l)}`), '', 'Ratings are heuristic observations, not a guarantee of agent task success.', '');
  return lines.join('\n');
}
export function experimentMarkdown(report) {
  const lines = ['# Context experiment', '', ...(report.demo ? ['**Synthetic demo; these are not measured results.**', ''] : []), `Repository: ${md(report.repository?.fullName || 'Not loaded')}`, `Commit: ${md(report.repository?.sha || 'Not loaded')}`, `State: ${md(report.state)}`, '', `Preregistration hash: ${md(report.registrationHash || 'Not registered')}`, '', md(report.pruneRule), '', '## Scorecard (0–10)', '', '| Condition | Text bytes | Scores | Median |', '| --- | ---: | --- | ---: |'];
  for (const row of report.decision?.table || []) lines.push(`| ${md(row.condition)} | ${row.bytes} | ${md(row.scores.join(', '))} | ${row.median ?? 'Incomplete'} |`);
  lines.push('', `Selected condition: ${md(report.decision?.selected || 'None')}. ${md(report.decision?.reason || report.error || 'In progress')}`, '', '## Text inventory and claims', '');
  for (const file of report.inventory) { lines.push(`### ${md(file.path)} (${file.bytes} bytes)`, ''); for (const c of file.claims) lines.push(`- ${md(c.kind)}: ${md(c.claim)}${c.start ? ` (lines ${c.start}–${c.end})` : ''}`); lines.push(''); }
  lines.push('## Observed text exposure', '', '| File | Trials with file reads | Trials with injection |', '| --- | ---: | ---: |');
  for (const file of report.exposure || []) lines.push(`| ${md(file.path)} | ${file.openedIn.length} | ${file.injectedIn.length} |`);
  lines.push('', 'File-read events and injected context are separate. Zero reads does not mean zero exposure. Full transcripts, probe results, controls, plan, and model identifiers are in the JSON export.', '', '## Proposed patch', '', report.patch !== null && report.state === 'complete' ? 'Download the patch separately and review it against the pinned commit. It has not been applied to the target repository.' : 'No validated patch is available.', '', '## Limitations', '', ...report.limitations.map(l => `- ${md(l)}`));
  if (report.error) lines.push('', `Stopped: ${md(report.error)}`);
  return lines.join('\n');
}
