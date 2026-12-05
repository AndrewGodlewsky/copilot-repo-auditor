const md = value => String(value ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]).replace(/[\\`*_\[\]{}()#!|]/g, '\\$&');
export function safeLink(value) { try { const u = new URL(value); return u.protocol === 'https:' && u.hostname === 'github.com' && !u.username && !u.password ? u.href : ''; } catch { return ''; } }
export function markdownReport(report) {
  const score = report.score;
  const scoreLines = score ? ['## Agent readiness', '', `**${score.value}/100 — ${md(score.band.label)}**`, '', score.provisional ? `Provisional: ${score.unknownPoints} points are unassessed, not confirmed failures.` : 'All scoring checks assessed.', '', ...(score.hasFailingCI ? ['**CI is failing at this commit. Resolve the linked failures.**', ''] : []), 'A preparation rating, not a certification of production safety.', '', '## Score breakdown', '', ...score.checks.flatMap(c => [`- **${md(c.label)}:** ${c.earned}/${c.weight} points; ${md(c.status)}. ${md(c.reason)}`, ...c.evidence.map(e => { const url = safeLink(e.url); return url && !report.demo ? `  - [${md(e.path)}${e.line ? `:${e.line}` : ''}](${url.replaceAll('(', '%28').replaceAll(')', '%29')})` : `  - ${md(e.path)}`; })]), ''] : [];
  const lines = ['# Repository readiness report', '', `Repository: ${md(report.repository.fullName)}`, `Commit: ${md(report.repository.sha)}`, `Captured: ${md(report.capturedAt)}`, `Rubric: ${md(report.rubricVersion)}`, '', ...(report.demo ? ['**Synthetic demo — not an audit of a real repository.**', ''] : []), ...scoreLines, '## Category observations', '', ...report.categories.map(c => `- **${md(c.name)}:** ${md(c.status)}. ${md(c.summary)}`), '', '## Findings', ''];
  for (const finding of report.findings) {
    lines.push(`### ${md(finding.title)}`, '', `${md(finding.status)} · ${md(finding.source)}`, '', md(finding.detail), '', `Next step: ${md(finding.action)}`, '');
    for (const e of finding.evidence) { const href = safeLink(e.url); lines.push(href && !report.demo ? `- [${md(e.path)}${e.line ? `:${e.line}` : ''}](${href.replaceAll('(', '%28').replaceAll(')', '%29')})` : `- ${md(e.path)}${e.line ? `:${e.line}` : ''}`); }
    lines.push('');
  }
  if (report.contextInventory) {
    lines.push('## Agent-facing text inventory', '', report.contextInventory.complete ? 'The observed Git tree is complete.' : 'The observed Git tree is partial; this inventory may omit files.', '', '| File | Kind | Bytes | Inspection |', '| --- | --- | ---: | --- |', ...report.contextInventory.files.map(f => `| ${md(f.path)} | ${md(f.kind)} | ${f.bytes ?? 'Unknown'} | ${md(f.inspection)} |`), '', md(report.contextInventory.note), '');
  }
  lines.push('## Copilot review', '', md(report.review.summary || report.review.error || report.review.state), '', '## Inspection limits', '', ...report.limitations.map(l => `- ${md(l)}`), '', 'Ratings are heuristic observations, not a guarantee of agent task success.', '');
  return lines.join('\n');
}
