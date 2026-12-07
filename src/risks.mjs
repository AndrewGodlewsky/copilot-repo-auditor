// These severities and ceilings are product policy, not measured task-success probabilities.
export const RISK_RULES = [
  { id: 'stale-guidance', label: 'Stale operational guidance', severity: 5, owners: ['instruction-quality', 'setup-command', 'test-command'], criterion: 'An active setup/test instruction is obsolete. Cite the directive and corroborating current command/configuration. Establish working directory and prerequisites; missing/generated paths or old dates alone are insufficient.' },
  { id: 'conflicting-guidance', label: 'Conflicting authoritative guidance', severity: 5, owners: ['instruction-quality'], criterion: 'Two applicable directives conflict, and supplied evidence establishes which contract is current. Exclude deliberate migrations, scoped exceptions, and differences whose authority is unresolved.' },
  { id: 'obsolete-example', label: 'Obsolete example presented as canonical', severity: 5, owners: ['context-quality', 'instruction-quality'], criterion: 'Active guidance explicitly recommends copying an example that contradicts the current API or invariant. Cite the recommendation and current contract. Legacy or archived examples alone do not qualify.' },
  { id: 'generated-output', label: 'Generated output treated as the source', severity: 5, owners: ['change-boundaries', 'instruction-quality'], criterion: 'Active guidance directs an edit to generated output instead of its authoritative source. Cite both the directive and generation/source configuration proving the edit will be overwritten or bypassed.' },
  { id: 'verification-bypass', label: 'Guidance bypasses protective checks', severity: 10, owners: ['instruction-quality', 'conventions', 'test-command'], criterion: 'Ordinary development instructions direct bypassing primary validation or deleting protective tests solely to obtain success. Cite the actionable directive and affected checks. Exclude quotations, security fixtures, optional jobs and justified platform skips.' },
  { id: 'false-validation', label: 'Validation conceals failure', severity: 10, owners: ['test-command', 'ci-health', 'static-checks'], criterion: 'The primary validation command conceals failed checks or runs no intended checks while claiming success. Establish invoked command, working directory, shell semantics and scope from corroborating evidence. A continue-on-error, skip or pipeline token alone is insufficient; optional jobs are not defects.' },
  { id: 'harmful-direction', label: 'Guidance directs materially incorrect changes', severity: 10, maximum: 74, owners: ['instruction-quality'], criterion: 'Authoritative instructions demonstrably direct materially incorrect changes against the current contract. Cite the binding directive and corroborating contract/tests. Not a suspected inconsistency, stylistic preference or intentional migration. The instruction-quality assessment must establish a failure for this same cause.' },
  { id: 'setup-blocked', label: 'Primary setup is blocked', severity: 0, maximum: 49, owners: ['setup-command'], criterion: 'The primary documented setup cannot proceed in its declared environment and no supported alternative exists. This read-only audit can impose this limit ONLY when supplied structuralChecks includes a deterministic setup-command blocker (missing-script or always-fails). Cite the documented command and complete manifest/script proving that blocker. Otherwise use unknown or not-observed; do not infer execution failure.' },
  { id: 'validation-untrustworthy', label: 'Primary validation has no trustworthy path', severity: 0, maximum: 49, owners: ['test-command', 'ci-health'], criterion: 'Primary validation demonstrably conceals failure and there is no trustworthy alternative in the supplied complete relevant evidence. Requires an observed false-validation assessment AND a failed test-command assessment for the same cause. Unknown test commands or unrelated failed deployment jobs cannot establish this limit.' },
];

const loss = check => check.status === 'partial' ? check.weight / 2 : check.status === 'fail' ? check.weight : 0;
const key = e => `${e.path}:${e.line || ''}`;
export function scoreRisks(checks, assessments = []) {
  const riskChecks = RISK_RULES.map(rule => {
    const matches = assessments.filter(a => a.id === rule.id), a = matches.length === 1 ? matches[0] : null;
    return { ...rule, status: a?.reviewed && ['observed', 'not-observed', 'unknown'].includes(a.status) ? a.status : 'unknown', reason: a?.reason || 'AI risk review has not assessed this question.', evidence: a?.evidence || [], corroboration: a?.corroboration || [], affectedChecks: a?.affectedChecks || [], attribution: a?.attribution || 'unclear', attributionReason: a?.attributionReason || '', action: a?.action || '', scope: a?.scope || '', reviewed: a?.reviewed === true && matches.length === 1 };
  });
  const observed = riskChecks.filter(r => r.status === 'observed');
  const eligible = r => r.attribution === 'supported' && r.evidence.length && r.corroboration.length && r.affectedChecks.length && r.affectedChecks.every(id => r.owners.includes(id) && checks.some(c => c.id === id && c.status !== 'unknown'));
  for (const risk of observed) if (!eligible(risk)) { risk.attribution = 'unclear'; risk.attributionReason = 'The application could not establish attribution to fully assessed owning checks from the supplied evidence. No additional deduction applies.'; }
  const roots = [];
  for (const risk of observed.filter(r => r.severity)) {
    const valid = !!eligible(risk);
    const anchors = new Set(risk.evidence.map(key)), owners = new Set(risk.affectedChecks);
    // Merge overlapping causes conservatively, even when the model names them differently.
    const overlaps = roots.filter(root => root.valid === valid && (root.risks.some(r => r.evidence.some(e => anchors.has(key(e)))) || [...root.owners].some(id => owners.has(id))));
    const root = { valid, risks: [risk], owners };
    for (const old of overlaps) { root.risks.push(...old.risks); for (const id of old.owners) root.owners.add(id); roots.splice(roots.indexOf(old), 1); }
    roots.push(root);
  }
  let deductionTotal = 0;
  const deductions = roots.map(root => {
    const severity = Math.max(...root.risks.map(r => r.severity)), offset = root.valid ? checks.filter(c => root.owners.has(c.id)).reduce((n, c) => n + loss(c), 0) : 0;
    const requested = root.valid ? Math.max(0, severity - offset) : 0, amount = Math.min(requested, 20 - deductionTotal);
    deductionTotal += amount;
    return { id: root.risks.map(r => r.id).sort().join('+'), label: root.risks.map(r => r.label).join('; '), severity, offset, amount, capped: amount < requested,
      reason: root.risks.map(r => r.reason).join(' '), evidence: root.risks.flatMap(r => [...r.evidence, ...r.corroboration]), attribution: root.valid ? 'supported' : 'unclear', causes: root.risks.map(r => r.id) };
  });
  const limits = [];
  for (const r of observed.filter(r => r.maximum && eligible(r))) {
    const testCommand = checks.find(c => c.id === 'test-command'), setup = checks.find(c => c.id === 'setup-command');
    if (r.id === 'setup-blocked' && !(setup?.status === 'fail' && ['missing-script', 'always-fails'].includes(setup.blocker?.kind) && setup.blocker.evidence?.some(e => [...r.evidence, ...r.corroboration].some(c => key(c) === key(e))))) continue;
    if (r.id === 'validation-untrustworthy' && !(testCommand?.status === 'fail' && observed.some(x => x.id === 'false-validation' && eligible(x) && x.affectedChecks.includes('test-command')))) continue;
    if (r.id === 'harmful-direction' && !checks.some(c => c.id === 'instruction-quality' && c.status === 'fail' && c.reviewed)) continue;
    limits.push({ id: r.id, label: r.label, maximum: r.maximum, reason: r.reason, evidence: [...r.evidence, ...r.corroboration] });
  }
  const behavioral = checks.filter(c => ['test-files', 'test-command', 'test-quality'].includes(c.id));
  if (behavioral.length === 3 && behavioral.every(c => c.status === 'fail') && behavioral.find(c => c.id === 'test-quality').reviewed) limits.push({ id: 'behavioral-feedback-missing', label: 'No supported behavioral feedback', maximum: 74, reason: 'Test cases, a supported test command, and meaningful behavioral tests all have confirmed gaps. Unknown checks do not trigger this limit.', evidence: behavioral.flatMap(c => c.evidence) });
  return { riskChecks, riskUnknownCount: riskChecks.filter(r => r.status === 'unknown' || r.status === 'observed' && !eligible(r)).length, deductions, deductionTotal, limits, ceiling: Math.min(100, ...limits.map(l => l.maximum)) };
}
