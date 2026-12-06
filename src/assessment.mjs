export function assessmentLabel(review, assessment) {
  if (assessment.reviewed) return 'Insufficient evidence';
  return { 'not-run': 'AI review not run', running: review.attempts > 1 ? 'Follow-up pending' : 'Awaiting AI review', failed: 'Review failed', cancelled: 'Review cancelled' }[review.state] || 'Assessment missing';
}
export function assessmentReason(review, assessment) {
  if (assessment.reviewed) return assessment.reason;
  return {
    'not-run': 'Enable Include Copilot review and run an audit to assess this item.',
    running: review.attempts > 1 ? 'Copilot has not returned a valid answer for this item. A targeted follow-up is requesting the missing assessment.' : 'Copilot has not returned this assessment yet.',
    failed: 'The AI review stopped before returning this assessment. Check the review error and logs, then rerun the audit.',
    cancelled: 'The AI review was cancelled before returning this assessment. Rerun the audit with Copilot review enabled.',
  }[review.state] || 'Copilot did not return a valid assessment. After the automatic follow-up, rerun the audit with an available model to try again.';
}

export function reviewIssueSummary(report) {
  const issues = report.review.rejectedItems || [];
  const recoveredCount = issues.filter(item => {
    if (!(report.review.attempts > item.attempt) || item.validation?.reason === 'too-many' || item.validation?.invalidFields?.includes('id')) return false;
    const { section, criterion, index } = item.validation || {};
    if (section === 'scoreChecks' || section === 'readinessChecks') {
      const checks = section === 'scoreChecks' ? report.score.checks.filter(c => c.review) : report.readiness.checks.map(c => ({ id: c.id, ...c.assessment }));
      return criterion ? checks.some(c => c.id === criterion && c.reviewed) : index === undefined && checks.length > 0 && checks.every(c => c.reviewed);
    }
    return ['response', 'json', 'structure'].includes(section) && report.review.state === 'complete';
  }).length;
  const unresolvedCount = issues.length - recoveredCount;
  const title = !issues.length ? '' : unresolvedCount ? 'Some AI output was excluded.' : 'AI answers recovered.';
  const detail = !issues.length ? '' : [
    recoveredCount ? `${recoveredCount} earlier response issue(s) were replaced by valid answers during the automatic follow-up.` : '',
    unresolvedCount ? `${unresolvedCount} response issue(s) remain excluded; validated results were retained.` : '',
    report.review.state === 'complete' ? 'All requested scoring and checklist answers were received. Answers may still identify insufficient evidence.' : report.review.state === 'running' ? 'Missing answers are being requested; the review is still running.' : 'Some requested answers are still missing.',
    'The diagnostic history remains in Show Logs and exported reports.',
  ].filter(Boolean).join(' ');
  return { rejectedCount: issues.length, recoveredCount, unresolvedCount, title, detail };
}

export function scoreUncertainty(report) {
  const unknown = report.score.checks.filter(c => c.status === 'unknown');
  if (!unknown.length) return '';
  const pending = unknown.filter(c => c.review && !c.reviewed).reduce((n, c) => n + c.weight, 0);
  const inspected = unknown.filter(c => !c.review).reduce((n, c) => n + c.weight, 0);
  const reviewed = unknown.filter(c => c.review && c.reviewed).reduce((n, c) => n + c.weight, 0);
  return [pending && `${pending} points await AI answers.`, inspected && `${inspected} points need more file or CI evidence.`, reviewed && `${reviewed} points were reviewed by AI but the evidence was insufficient.`].filter(Boolean).join(' ');
}
