export function isReviewUnavailable(review, assessment) {
  return Boolean(assessment?.review && assessment.status === 'unknown' && !assessment.reviewed && ['failed', 'incomplete'].includes(review?.state));
}
export function assessmentLabel(review, assessment) {
  if (assessment.reviewed) return 'Insufficient evidence';
  return {
    'not-run': 'AI review not run',
    running: review.attempts > 1 ? 'Follow-up pending' : 'Awaiting AI review',
    failed: 'Not reviewed — AI did not complete',
    cancelled: 'Review cancelled',
  }[review.state] || 'Not reviewed — AI answer missing';
}
export function assessmentReason(review, assessment) {
  if (assessment.reviewed) return assessment.reason;
  return {
    'not-run': 'Enable Include Copilot review and run an audit to assess this item.',
    running: review.attempts > 1 ? 'Copilot has not returned a valid answer for this item. A targeted follow-up is requesting the missing assessment.' : 'Copilot has not returned this assessment yet.',
    failed: 'This check was not reviewed because the AI review did not complete and no deterministic fallback signal could establish it from the sampled files. This is not a confirmed repository failure; inspect Show Logs and rerun the audit.',
    cancelled: 'The AI review was cancelled before returning this assessment. Rerun the audit with Copilot review enabled.',
  }[review.state] || 'This check was not reviewed because Copilot did not return a valid answer after the automatic follow-up, and no deterministic fallback signal could establish it. This is not a confirmed repository failure; rerun the audit with an available model to try again.';
}

export function reviewIssueSummary(report) {
  const issues = report.review.rejectedItems || [];
  const recoveredCount = issues.filter(item => {
    if (!(report.review.attempts > item.attempt) || item.validation?.reason === 'too-many' || item.validation?.invalidFields?.includes('id')) return false;
    const { section, criterion, index } = item.validation || {};
    if (section === 'scoreChecks' || section === 'readinessChecks' || section === 'riskChecks') {
      const checks = section === 'scoreChecks' ? report.score.checks.filter(c => c.review) : section === 'riskChecks' ? report.score.riskChecks || [] : (report.readiness?.checks || []).map(c => ({ id: c.id, ...c.assessment }));
      return criterion ? checks.some(c => c.id === criterion && c.reviewed) : index === undefined && checks.length > 0 && checks.every(c => c.reviewed);
    }
    return ['response', 'json', 'structure'].includes(section) && report.review.state === 'complete';
  }).length;
  const unresolvedCount = issues.length - recoveredCount;
  const title = !issues.length ? '' : unresolvedCount ? 'Some AI output was excluded.' : 'AI answers recovered.';
  const detail = !issues.length ? '' : [
    recoveredCount ? `${recoveredCount} earlier response issue(s) were replaced by valid answers during the automatic follow-up.` : '',
    unresolvedCount ? `${unresolvedCount} response issue(s) remain excluded; validated results were retained.` : '',
    report.review.state === 'complete' ? `All requested scoring${report.review.checklistTotal ? ', checklist,' : ''}${report.score?.riskChecks ? `${report.review.checklistTotal ? ' and' : ' and'} risk` : report.review.checklistTotal ? '' : ''} answers were received. Answers may still identify insufficient evidence.` : report.review.state === 'running' ? 'Missing answers are being requested; the review is still running.' : 'Some requested answers are still missing.',
    'The diagnostic history remains in Show Logs and exported reports.',
  ].filter(Boolean).join(' ');
  return { rejectedCount: issues.length, recoveredCount, unresolvedCount, title, detail };
}

export function scoreUncertainty(report) {
  const unknown = report.score.checks.filter(c => c.status === 'unknown');
  const fallbackCount = report.score.checks.filter(c => c.fallback).length;
  const pending = unknown.filter(c => c.review && !c.reviewed).reduce((n, c) => n + c.weight, 0);
  const inspected = unknown.filter(c => !c.review).reduce((n, c) => n + c.weight, 0);
  const reviewed = unknown.filter(c => c.review && c.reviewed).reduce((n, c) => n + c.weight, 0);
  const risks = report.score.riskChecks?.filter(c => c.status === 'unknown') || [];
  const missingRisks = risks.filter(c => !c.reviewed).length, reviewedRisks = risks.length - missingRisks;
  const unclear = report.score.deductions?.some(d => d.attribution === 'unclear');
  const aiStopped = ['failed', 'incomplete'].includes(report.review?.state);
  return [
    fallbackCount && `${fallbackCount} check(s) were assessed by deterministic fallback because AI review did not complete.`,
    pending && (aiStopped ? `${pending} points were not reviewed because AI review did not complete (not confirmed failures).` : `${pending} points await AI answers.`),
    inspected && `${inspected} points need more file or CI evidence.`,
    reviewed && `${reviewed} points were reviewed by AI but the evidence was insufficient.`,
    missingRisks && `${missingRisks} risk question(s) await AI answers.`,
    reviewedRisks && `${reviewedRisks} risk question(s) were reviewed but need more evidence.`,
    unclear && 'Score attribution remains unresolved for observed concerns; they add no extra deduction.',
    (report.score.riskUnknownCount || risks.length) && 'Unknown risks cause no deduction or readiness limit; they keep the score provisional.',
  ].filter(Boolean).join(' ');
}

export function scoreConfidence(score) {
  if (!score.provisional) return score.riskChecks ? 'All scoring and risk checks assessed' : 'All scoring checks assessed';
  const unknownRisks = score.riskUnknownCount ?? score.riskChecks?.filter(c => c.status === 'unknown').length ?? 0;
  return [score.unknownPoints > 0 && `${score.unknownPoints} points not yet assessed`, unknownRisks > 0 && `${unknownRisks} risk question(s) unresolved`].filter(Boolean).join('; ') || 'Evidence remains incomplete';
}
