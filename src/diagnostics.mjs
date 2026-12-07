const EVENTS = {
  'session.started': ['info', 'Canvas session started.'],
  'page.loaded': ['info', 'Plugin page loaded; reconnecting to the current canvas session.'],
  'plugin.update-started': ['info', 'Checking the installed plugin and refreshing its marketplace catalog.'],
  'plugin.update-installing': ['info', 'Copilot is installing an update for Repository Auditor.'],
  'plugin.update-complete': ['info', 'Installed plugin version verified; restartRequired indicates whether a new Copilot session is needed.'],
  'plugin.update-failed': ['error', 'The plugin update could not be confirmed. Inspect the diagnostic error or update through Copilot Customize.'],
  'plugin.update-deferred': ['info', 'Plugin update deferred while audit work is running; page reload remains available.'],
  'plugin.update-unavailable': ['info', 'This host does not expose the required plugin update APIs. Use Copilot Customize to update the plugin.'],
  'history.saved': ['info', 'Audit report saved to local history.'],
  'history.save-failed': ['error', 'Audit report could not be saved to local history; the live report remains available for download.'],
  'history.list-failed': ['error', 'Saved audit history could not be listed.'],
  'history.read-failed': ['error', 'A saved HTML report could not be read.'],
  'history.removed': ['info', 'A saved audit report was removed from local history.'],
  'history.remove-failed': ['error', 'A saved audit report could not be removed.'],
  'settings.warning': ['warn', 'Saved settings could not be read. Defaults are in use; check the settings folder.'],
  'settings.saved': ['info', 'Plugin settings saved.'],
  'models.loaded': ['info', 'Available Copilot models loaded.'],
  'models.failed': ['error', 'Could not load Copilot models. Check Copilot sign-in and reopen the canvas.'],
  'audit.started': ['info', 'Read-only audit started.'],
  'audit.progress': ['info', 'Repository inspection advanced to the next stage.'],
  'audit.identity': ['info', 'Collection identity checked before and after repository inspection. Comparison details exclude account names and credentials.'],
  'audit.coverage': ['info', 'File inspection finished. Coverage counts distinguish discovered, selected, read, omitted, and unavailable files.'],
  'review.started': ['info', 'Copilot evidence review started.'],
  'review.progress': ['info', 'Copilot review operation advanced.'],
  'review.prepared': ['info', 'Bounded evidence and requested assessments prepared.'],
  'review.response': ['info', 'Copilot request returned; response has not yet passed validation.'],
  'review.validated': ['info', 'Validated AI items applied. rejectedCount is historical; recoveredCount and unresolvedCount describe the current result.'],
  'review.item-rejected': ['warn', 'Invalid AI output was excluded; other validated results are preserved.'],
  'review.response-rejected': ['warn', 'The AI response could not be read; validated results are preserved.'],
  'review.followup': ['info', 'Requesting missing AI assessments once; validated results are preserved.'],
  'review.incomplete': ['warn', 'AI assessments are still missing after the follow-up. Rerun with an available model; do not treat the report as a complete AI review.'],
  'review.failed': ['error', 'Copilot review failed; inspect the stage and diagnostic error below. File inspection and validated assessments are preserved.'],
  'audit.score': ['info', 'Score calculation completed. Base points, additional deductions, readiness ceiling and final score are recorded separately.'],
  'audit.deduction': ['info', 'An observed risk was accounted for. Existing losses are credited; unclear attribution cannot add a deduction.'],
  'audit.score-limit': ['info', 'A supported readiness limit applies to the final score.'],
  'audit.complete': ['info', 'Audit finished.'],
  'audit.risk-unassessed': ['info', 'A harmful-guidance question remains unassessed or has unclear attribution. Unknown risk does not create a deduction.'],
  'audit.unassessed': ['info', 'This scoring check remains unassessed. assessmentSource distinguishes missing AI answers from insufficient evidence; unassessed points are not confirmed failures.'],
  'audit.failed': ['error', 'Repository inspection failed. Check the error shown in the report, repository access, and GitHub connectivity.'],
  'experiment.started': ['info', 'Isolated context experiment started.'],
  'experiment.progress': ['info', 'Context experiment advanced to the next stage.'],
  'experiment.complete': ['info', 'Context experiment finished.'],
  'experiment.failed': ['error', 'Context experiment stopped. Review the report error and partial evidence; no proposed patch is available.'],
  'run.cancel-requested': ['info', 'Cancellation requested; waiting for cleanup.'],
  'run.cancelled': ['warn', 'Run cancelled.'],
  'request.rejected': ['warn', 'A request was rejected. Check the message in the canvas and the selected inputs.'],
  'demo.loaded': ['info', 'Synthetic demo loaded; no repository or model was contacted.'],
  'client.failed': ['error', 'The page reported a script error. Refresh the page; if it persists, include these logs with feedback.'],
  'logs.cleared': ['info', 'Diagnostic logs cleared.'],
};
const STAGES = new Set(['resolve', 'tree', 'files', 'ci', 'inspection', 'review', 'review-preparation', 'review-request', 'review-validation', 'sdk-runtime', 'sdk-auth', 'sdk-models', 'sdk-workspace', 'sdk-start', 'sdk-session', 'sdk-identity', 'sdk-tools', 'sdk-generate', 'sdk-cleanup', 'preflight', 'inventory', 'planning', 'controls', 'trials', 'judging', 'regressions', 'validation', 'complete']);
const CODES = new Set(['REVIEW_CLEANUP', 'REVIEW_IDENTITY', 'REVIEW_TIMEOUT', 'REVIEW_CANCELLED', 'REVIEW_BUDGET', 'REVIEW_RESPONSE', 'REVIEW_JSON', 'REVIEW_STRUCTURE', 'REVIEW_FINDING', 'REVIEW_SCORE', 'REVIEW_CHECKLIST', 'REVIEW_RISK', 'REVIEW_CITATION', 'REVIEW_CI_CITATION', 'ENOENT', 'EACCES', 'EPERM', 'ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND', 'ABORT_ERR']);
const NUMBERS = ['attempt', 'elapsedMs', 'timeoutMs', 'promptChars', 'responseChars', 'schemaChars', 'filesSent', 'scoreRequested', 'checklistRequested', 'riskRequested', 'riskReturned', 'riskUnknownCount', 'scoreReturned', 'checklistReturned', 'modelCount', 'rejectedCount', 'newRejectedCount', 'recoveredCount', 'unresolvedCount', 'unknownPoints', 'filesRead', 'filesSelected', 'filesEligible', 'filesOmitted', 'filesUnreadable'];
const REDACTED = Symbol('redactedDiagnosticError');
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function redact(text, sensitive = []) {
  let result = String(text || '');
  for (const value of sensitive) {
    if (typeof value === 'string' && value.length > 2) {
      if (value.length > 256) result = result.replaceAll(value, '[redacted]');
      else result = result.replace(new RegExp(escapeRegex(value), 'gi'), '[redacted]');
    }
  }
  return result
    .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*/g, '[credential]')
    .replace(/(?:gh[pousr]_|github_pat_|sk-|npm_|xox[baprs]-|(?:sk|rk)_live_)[a-zA-Z0-9_-]+/g, '[credential]')
    .replace(/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, '[credential]')
    .replace(/\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g, '[credential]')
    .replace(/\b(?:Bearer|Basic)\s+\S+/gi, '[authorization]')
    .replace(/\b(?:token|password|authorization|api[_-]?key|client[_-]?secret|secret|cookie)\s*[:=]\s*\S+/gi, '[credential]')
    .replace(/(?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp|ssh):\/\/[^\s"'<>]+/gi, '[url]')
    .replace(/\bgit@[^\s"'<>]+/gi, '[url]')
    .replace(/\\\\[^\s"'<>\\]+\\[^\s"'<>]+/g, '[path]')
    .replace(/[a-z]:[\\/][^\s"'<>]+/gi, '[path]')
    .replace(/(?:^|\s)\/(?:[^\s/]+\/)+[^\s]*/g, ' [path]')
    .replace(/"[^"\r\n]*"|`[^`\r\n]*`|(?<!\w)'[^'\r\n]*'(?!\w)/g, '[quoted detail]')
    .replace(/(?:\{|\[(?=\s*["{\d]))[\s\S]*/, '[structured detail omitted]')
    .replace(/[\r\n\t]+/g, ' ').slice(0, 1200);
}

function identityDetails(value) {
  if (!['collector-recheck','collector-to-copilot','copilot-to-helper','copilot-recheck','helper-recheck'].includes(value?.check) || !['match','expected-unavailable','actual-unavailable','login-mismatch','host-mismatch'].includes(value?.reason)) return undefined;
  const result = {check:value.check,reason:value.reason};
  for (const key of ['expectedAuthenticated','actualAuthenticated','expectedLoginPresent','actualLoginPresent','loginMatch','hostMatch']) if (typeof value[key] === 'boolean' || value[key] === null && ['loginMatch','hostMatch'].includes(key)) result[key] = value[key];
  for (const key of ['expectedHostFormat','actualHostFormat']) if (['missing','invalid','hostname','https-origin'].includes(value[key])) result[key] = value[key];
  return result;
}

export function diagnosticError(error, sensitive = [], depth = 0) {
  if (error?.[REDACTED]) return structuredClone(error);
  const name = ['Error', 'TypeError', 'SyntaxError', 'RangeError', 'AbortError', 'TimeoutError', 'ResponseError'].includes(error?.name) ? error.name : 'Error';
  const code = typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(error.code) || Number.isSafeInteger(error?.code) ? error.code : undefined;
  // JSON parser messages can quote the model's response; retain only its offset.
  const responseJSON = code === 'REVIEW_JSON' || error?.validation?.section === 'json';
  const message = responseJSON ? 'The model response could not be parsed as JSON.' : redact(error?.message || 'An operation failed without an error message.', sensitive);
  const position = responseJSON ? error.position ?? Number(/position (\d+)/.exec(error.message)?.[1]) : NaN;
  const status = error?.statusCode ?? error?.status ?? error?.response?.status;
  const identity = identityDetails(error?.identity);
  const validation = {};
  if (['response', 'json', 'structure', 'summary', 'findings', 'scoreChecks', 'readinessChecks', 'riskChecks'].includes(error?.validation?.section)) {
    validation.section = error.validation.section;
    if (Number.isSafeInteger(error.validation.index) && error.validation.index >= 0) validation.index = error.validation.index;
    if (typeof error.validation.criterion === 'string' && /^[a-z][a-z-]{1,80}$/.test(error.validation.criterion)) validation.criterion = error.validation.criterion;
    if (Array.isArray(error.validation.invalidFields)) validation.invalidFields = error.validation.invalidFields.filter(field => ['id', 'duplicate', 'status', 'reason', 'action', 'citations', 'externalEvidence', 'category', 'title', 'detail', 'summary', 'findings', 'scope', 'attribution', 'attributionReason', 'affectedChecks', 'corroboration', 'blockerEvidence'].includes(field));
    if (['undefined', 'null', 'string', 'number', 'boolean', 'array', 'object'].includes(error.validation.actualType)) validation.actualType = error.validation.actualType;
    if (['wrong-type', 'too-many', 'too-long', 'empty'].includes(error.validation.reason)) validation.reason = error.validation.reason;
    for (const key of ['actualCount', 'actualChars', 'limit']) if (Number.isSafeInteger(error.validation[key]) && error.validation[key] >= 0) validation[key] = error.validation[key];
  }
  const output = { name, ...(code !== undefined ? { code } : {}), message, ...(identity ? {identity} : {}), ...(Number.isSafeInteger(position) ? { position } : {}), ...(Object.keys(validation).length ? { validation } : {}), ...(Number.isInteger(status) && status >= 400 && status <= 599 ? { status } : {}), ...(error?.cause && depth < 2 ? { cause: diagnosticError(error.cause, sensitive, depth + 1) } : {}) };
  Object.defineProperty(output, REDACTED, { value: true });
  return output;
}

export function reviewStep(record = () => {}, sensitive = []) {
  return async (stage, operation, metadata = {}) => {
    const started = performance.now();
    record({ stage, outcome: 'started', ...metadata });
    try {
      const result = await operation();
      record({ stage, outcome: 'complete', ...metadata, elapsedMs: Math.round(performance.now() - started) });
      return result;
    } catch (error) {
      record({ stage, outcome: error?.code === 'REVIEW_CANCELLED' ? 'cancelled' : 'failed', ...metadata, elapsedMs: Math.round(performance.now() - started), code: error?.code, error: diagnosticError(error, sensitive) });
      throw error;
    }
  };
}

// Diagnostic errors are bounded/redacted; never include raw responses, prompts, or stack traces.
export function createDiagnostics(limit = 500) {
  const entries = []; let dropped = 0;
  return {
    record(event, { run, stage, code, status, error, ...metadata } = {}) {
      if (!Object.hasOwn(EVENTS, event)) throw new Error('Unknown diagnostic event.');
      const [level, message] = EVENTS[event];
      const entry = { time: new Date().toISOString(), level, event, message };
      if (Number.isSafeInteger(run) && run > 0) entry.run = run;
      if (STAGES.has(stage)) entry.stage = stage;
      if (CODES.has(code) || code === 'REVIEW_FORMAT_UNSUPPORTED') entry.code = code;
      if (Number.isInteger(status) && status >= 400 && status <= 599) entry.status = status;
      for (const key of NUMBERS) if (Number.isSafeInteger(metadata[key]) && metadata[key] >= 0) entry[key] = metadata[key];
      if (['standard', 'deep'].includes(metadata.inspectionDepth)) entry.inspectionDepth = metadata.inspectionDepth;
      for (const key of ['basePoints','deductionTotal','ceiling','ceilingReduction','finalScore','offset','points']) if (Number.isFinite(metadata[key]) && metadata[key] >= 0 && metadata[key] <= 100) entry[key] = metadata[key];
      if (['supported','unclear'].includes(metadata.attribution)) entry.attribution = metadata.attribution;
      if (typeof metadata.treeComplete === 'boolean') entry.treeComplete = metadata.treeComplete;
      if (typeof metadata.criterion === 'string' && /^[a-z][a-z-]{1,80}$/.test(metadata.criterion)) entry.criterion = metadata.criterion;
      if (['ai-insufficient-evidence', 'ai-answer-missing', 'file-inspection'].includes(metadata.assessmentSource)) entry.assessmentSource = metadata.assessmentSource;
      for (const key of ['runningVersion', 'installedVersion', 'latestVersion']) if (typeof metadata[key] === 'string' && /^\d+\.\d+\.\d+$/.test(metadata[key])) entry[key] = metadata[key];
      if (typeof metadata.restartRequired === 'boolean') entry.restartRequired = metadata.restartRequired;
      if (Number.isSafeInteger(metadata.warningCount) && metadata.warningCount >= 0) entry.warningCount = metadata.warningCount;
      if (['started', 'complete', 'failed', 'cancelled', 'fallback', 'verified'].includes(metadata.outcome)) entry.outcome = metadata.outcome;
      if (['not-run', 'running', 'complete', 'incomplete', 'failed', 'cancelled'].includes(metadata.reviewState)) entry.reviewState = metadata.reviewState;
      if (['json-schema', 'prompt-json'].includes(metadata.responseFormat)) entry.responseFormat = metadata.responseFormat;
      if (typeof metadata.model === 'string' && /^[a-z0-9][a-z0-9._:+/-]{0,127}$/i.test(metadata.model)) entry.model = metadata.model;
      if (['win32', 'darwin', 'linux'].includes(metadata.platform)) entry.platform = metadata.platform;
      if (['x64', 'arm64', 'ia32'].includes(metadata.arch)) entry.arch = metadata.arch;
      if (typeof metadata.nodeVersion === 'string' && /^\d+\.\d+\.\d+$/.test(metadata.nodeVersion)) entry.nodeVersion = metadata.nodeVersion;
      const identity = identityDetails(metadata.identity); if (identity) entry.identity = identity;
      if (error) entry.error = diagnosticError(error);
      if (entry.outcome === 'failed') entry.level = 'error';
      if (entry.outcome === 'fallback') entry.level = 'warn';
      entries.push(entry); if (entries.length > limit) { entries.shift(); dropped++; }
    },
    snapshot: () => ({ entries: structuredClone(entries), dropped, limit }),
    clear() { entries.length = 0; dropped = 0; this.record('logs.cleared'); },
  };
}
