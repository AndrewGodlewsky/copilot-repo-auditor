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
