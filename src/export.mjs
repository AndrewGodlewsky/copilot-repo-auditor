import { findingGroups, scoreCalculation, deductionExplanation } from './report-view.mjs';
import { assessmentLabel, assessmentReason, reviewIssueSummary, scoreUncertainty, scoreConfidence } from './assessment.mjs';
import { VERSION } from './releases.mjs';
const md = value => String(value ?? '').replace(/\r\n?|\n/g, ' ').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]).replace(/[\\`*_\[\]{}()#!|]/g, '\\$&');
export function exportFilename(report, ext) {
  const slug = String(report?.repository?.fullName || 'report').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'report';
  const sha = String(report?.repository?.sha || '').replace(/[^a-zA-Z0-9]+/g, '').slice(0, 7);
  const safeExt = String(ext || 'txt').replace(/[^a-zA-Z0-9]+/g, '') || 'txt';
  return `repo-audit-${slug}${sha ? `-${sha}` : ''}.${safeExt}`;
}
export function safeLink(value, allowedHosts = []) {
  try {
    const u = new URL(value);
    const host = u.hostname.toLowerCase();
    const allowed = new Set(['github.com', ...allowedHosts.map(h => String(h || '').trim().toLowerCase()).filter(Boolean)]);
    return u.protocol === 'https:' && allowed.has(host) && !u.username && !u.password && !u.port ? u.href : '';
  } catch { return ''; }
}
export function reportAllowedHosts(report) {
  const hosts = [];
  if (typeof report?.repository?.host === 'string' && report.repository.host && report.repository.host !== 'local') hosts.push(report.repository.host);
  try {
    if (report?.repository?.url) {
      const u = new URL(report.repository.url);
      if (u.protocol === 'https:' && !u.username && !u.password && !u.port) hosts.push(u.hostname);
    }
  } catch {}
  return hosts;
}
function scoreAdjustmentsMarkdown(report, allowedHosts = []) {
  const score = report.score;
  if (score.baseEarned === undefined && !score.riskChecks) return [];
  const c = scoreCalculation(score);
  const evidence = items => (items || []).map(e => {
    const href = safeLink(e.url, allowedHosts), label = md(e.path + (e.line ? `:${e.line}` : ''));
    return href && !report.demo ? `- [${label}](${href.replaceAll('(', '%28').replaceAll(')', '%29')})` : `- ${label}`;
  });
  const lines = ['### Final score calculation', '', `Base points: ${c.base}/100 − ${c.deductions} ${c.deductions === 1 ? 'extra deduction' : 'extra deductions'} = ${c.beforeLimit} before readiness limits${c.deductions > c.base ? ' (floored at zero)' : ''}.`, '', c.ceiling < 100 ? `Readiness limit: maximum ${c.ceiling}; ${c.reduction} point reduction after deductions.` : 'No readiness limit applied.', '', `**Final score: ${score.value}/100** (rounded).`, '', 'Category totals show base points. Extra deductions total at most 20 points. Only the strictest supported readiness limit applies. Unknown risks do not reduce the score.', ''];
  if (score.deductions?.length) lines.push('### Supported concerns', '');
  for (const d of score.deductions || []) lines.push(`#### ${md(d.label)}`, '', md(deductionExplanation(d)), '', md(d.reason), '', ...evidence(d.evidence), '', 'Next step: Correct the cited active guidance or validation path, then run a new audit.', '');
  if (score.limits?.length) lines.push('### Readiness limits', '');
  for (const limit of score.limits || []) lines.push(`#### ${md(limit.label)} — maximum ${limit.maximum}`, '', md(limit.reason), '', ...evidence(limit.evidence), '');
  if (score.riskChecks?.length) {
    lines.push('### Risk review', '', 'Risk questions are separate from weighted points. Not observed means no supported occurrence in this sample; it is not proof of absence. Unknown risks are not confirmed problems.', '');
    const labels = { observed: 'Observed', 'not-observed': 'Not observed in the sample', unknown: 'Needs evidence' };
    for (const risk of score.riskChecks) lines.push(`- **${md(risk.label)}:** ${md(labels[risk.status] || 'Needs evidence')}${risk.status === 'unknown' ? `; ${risk.reviewed ? 'reviewed but evidence insufficient' : 'AI answer missing'}` : ''}. ${md(risk.reason)}${risk.status === 'observed' ? ` Scope: ${md(risk.scope)}. Attribution: ${md(risk.attribution)}. ${md(risk.attributionReason)}` : ''}`, ...evidence([...(risk.evidence || []), ...(risk.corroboration || [])]).map(line => `  ${line}`));
    lines.push('');
  }
  return lines;
}
export function markdownReport(report) {
  const score = report.score, allowedHosts = reportAllowedHosts(report);
  const issues = reviewIssueSummary(report);
  const scoreLines = score ? ['## AI development readiness', '', ...(issues.rejectedCount ? [md(issues.title), '', md(issues.detail), ''] : []), `**${score.value}/100 — ${md(score.band.label)}**`, '', score.provisional ? `Provisional: ${md(scoreConfidence(score))}. Unassessed points and unknown risks are not confirmed failures. ${md(scoreUncertainty(report))}` : `${md(scoreConfidence(score))}.`, '', ...(score.hasFailingCI ? ['**CI is failing at this commit. Resolve the linked failures.**', ''] : []), 'A preparation rating, not a certification of production safety.', '', '## Score breakdown', '', ...scoreAdjustmentsMarkdown(report, allowedHosts), ...score.checks.flatMap(c => [`- **${md(c.label)}:** ${c.earned}/${c.weight} points; ${md(c.review && c.status === 'unknown' ? assessmentLabel(report.review, c) : c.status)}. ${md(c.review && c.status === 'unknown' ? assessmentReason(report.review, c) : c.reason)}`, ...c.evidence.map(e => { const url = safeLink(e.url, allowedHosts); return url && !report.demo ? `  - [${md(e.path)}${e.line ? `:${e.line}` : ''}](${url.replaceAll('(', '%28').replaceAll(')', '%29')})` : `  - ${md(e.path)}${e.line ? `:${e.line}` : ''}`; })]), ''] : [];
  const lines = ['# Repository readiness report', '', `Repository: ${md(report.repository.fullName)}`, `Commit: ${md(report.repository.sha)}`, `Captured: ${md(report.capturedAt)}`, `Rubric: ${md(report.rubricVersion)}`, '', ...(report.demo ? ['**Synthetic demo — not an audit of a real repository.**', ''] : []), ...scoreLines, '## Findings', ''];
  const groups = findingGroups(report);
  for (const [heading, items] of [['Recommended changes', groups.improvements], ['What is working', groups.strengths], ['Needs more evidence (not confirmed defects)', groups.gaps]]) {
    if (!items.length) continue;
    lines.push(`## ${heading}`, '');
  for (const finding of items) {
    lines.push(`### ${md(finding.title)}`, '', `${md(finding.status)} · ${md(finding.source)}`, '', md(finding.detail), '', `Next step: ${md(finding.action)}`, '');
    for (const e of finding.evidence) { const href = safeLink(e.url, allowedHosts); lines.push(href && !report.demo ? `- [${md(e.path)}${e.line ? `:${e.line}` : ''}](${href.replaceAll('(', '%28').replaceAll(')', '%29')})` : `- ${md(e.path)}${e.line ? `:${e.line}` : ''}`); }
    lines.push('');
  }
  }
  if (report.contextInventory) {
    lines.push('## Agent-facing text inventory', '', report.contextInventory.complete ? 'The observed Git tree is complete.' : 'The observed Git tree is partial; this inventory may omit files.', '', '| File | Kind | Bytes | Inspection |', '| --- | --- | ---: | --- |', ...report.contextInventory.files.map(f => `| ${md(f.path)} | ${md(f.kind)} | ${f.bytes ?? 'Unknown'} | ${md(f.inspection)} |`), '', md(report.contextInventory.note), '');
  }
  if (report.coverage) { const c = report.coverage; lines.push('## Audit coverage', '', `${c.filesRead} files inspected out of ${c.eligibleFiles ?? 'an unrecorded number of'} eligible files; ${c.notSelected ?? 'unrecorded'} outside the sample. ${report.review.filesSent ?? 0} excerpts supplied to AI.`, '', c.treeComplete ? 'Observed tree complete; file content is still sampled.' : 'Partial file tree: more files may exist.', '', 'Deep inspection reads up to 180 files; Standard up to 60. AI receives at most 60 representative excerpts within 45,000 content characters. Neither is a whole-repository review.', ''); if (c.inspectedFiles?.length) lines.push('| File | Inspection characters | Truncated |', '| --- | ---: | --- |', ...c.inspectedFiles.map(f => `| ${md(f.path)} | ${f.chars} | ${f.truncated ? 'Yes' : 'No'} |`), ''); }
  lines.push('## Copilot review', '', `State: ${md(report.review.state)}`, ...(report.review.scoreTotal ? [`Responses: ${report.review.scoreReturned}/${report.review.scoreTotal} scoring checks${report.review.checklistTotal ? `; ${report.review.checklistReturned}/${report.review.checklistTotal} analysis criteria` : ''}${report.review.riskTotal ? `; ${report.review.riskReturned}/${report.review.riskTotal} risk questions` : ''}.`] : []), ...[report.review.summary, report.review.error].filter(Boolean).map(md), '');
  if (report.review.rejectedItems?.length) lines.push('### Excluded AI output', '', 'Invalid items or sections were excluded; validated results were retained. Rejection history remains here even when a follow-up repairs an assessment.', '', ...report.review.rejectedItems.map(item => `- Attempt ${item.attempt}, ${md(item.validation?.section || 'response')} ${Number.isInteger(item.validation?.index) ? `item ${item.validation.index + 1}` : "section"}${item.validation?.criterion ? ` (${md(item.validation.criterion)})` : ''}: ${md(item.code)}. ${md(item.message)}${item.validation?.invalidFields?.length ? ` Rejected fields: ${item.validation.invalidFields.map(md).join(', ')}.` : ''}`), '');
  lines.push('## Other limits', '', ...report.limitations.map(l => `- ${md(l)}`), '', 'Ratings are heuristic observations, not a guarantee of agent task success.', '');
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
const SARIF_LEVEL = { Blocked: 'error', 'Needs attention': 'warning', Unknown: 'note' };
const SARIF_RANK = { Blocked: 0, 'Needs attention': 1, Unknown: 2 };
export function sarifReport(report) {
  const items = (report.findings || [])
    .filter(f => Object.hasOwn(SARIF_LEVEL, f.status))
    .sort((a, b) => SARIF_RANK[a.status] - SARIF_RANK[b.status]);
  const rulesById = new Map();
  const results = [];
  for (let i = 0; i < items.length; i++) {
    const finding = items[i];
    const level = SARIF_LEVEL[finding.status] || 'note';
    const rawId = finding.id || `finding-${finding.category || 'general'}-${i + 1}`;
    const ruleId = String(rawId).replace(/[^a-zA-Z0-9._-]+/g, '-');
    if (!rulesById.has(ruleId)) {
      rulesById.set(ruleId, {
        id: ruleId,
        shortDescription: { text: String(finding.title || ruleId) },
        fullDescription: { text: String(finding.detail || finding.title || '') },
        help: { text: String(finding.action || '') },
        defaultConfiguration: { level },
        properties: { category: finding.category || 'general', source: finding.source || 'File inspection', status: finding.status || 'Unknown' },
      });
    }
    const locations = (finding.evidence || []).filter(e => e?.path).map(e => ({
      physicalLocation: {
        artifactLocation: { uri: String(e.path) },
        ...(Number.isInteger(e.line) && e.line > 0 ? { region: { startLine: e.line } } : {}),
      },
    }));
    const messageParts = [finding.title, finding.detail, finding.action ? `Next step: ${finding.action}` : ''].filter(Boolean);
    results.push({
      ruleId,
      level,
      message: { text: messageParts.join(' — ') },
      ...(locations.length ? { locations } : {}),
      properties: { status: finding.status || 'Unknown', source: finding.source || 'File inspection', category: finding.category || 'general' },
    });
  }
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'copilot-repo-auditor',
            informationUri: 'https://github.com/AndrewGodlewsky/copilot-repo-auditor',
            version: VERSION,
            rules: [...rulesById.values()],
          },
        },
        invocations: [
          {
            executionSuccessful: true,
            properties: {
              repository: report.repository?.fullName || '',
              commit: report.repository?.sha || '',
              score: report.score?.value ?? null,
              band: report.score?.band?.label || '',
              provisional: Boolean(report.score?.provisional),
              rubricVersion: report.rubricVersion || report.score?.version || '',
            },
          },
        ],
        results,
      },
    ],
  };
}
