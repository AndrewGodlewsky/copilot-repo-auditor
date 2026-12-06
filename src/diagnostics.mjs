const EVENTS = {
  'session.started': ['info', 'Canvas session started.'],
  'settings.warning': ['warn', 'Saved settings could not be read. Defaults are in use; check the settings folder.'],
  'settings.saved': ['info', 'Plugin settings saved.'],
  'models.loaded': ['info', 'Available Copilot models loaded.'],
  'models.failed': ['error', 'Could not load Copilot models. Check Copilot sign-in and reopen the canvas.'],
  'audit.started': ['info', 'Read-only audit started.'],
  'audit.progress': ['info', 'Repository inspection advanced to the next stage.'],
  'review.started': ['info', 'Copilot evidence review started.'],
  'review.followup': ['info', 'Requesting missing AI assessments once; validated results are preserved.'],
  'review.incomplete': ['warn', 'AI assessments are still missing after the follow-up. Rerun with an available model; do not treat the report as a complete AI review.'],
  'review.failed': ['error', 'Copilot review failed; file inspection and validated assessments are preserved. Check sign-in, model availability, and SDK compatibility.'],
  'audit.complete': ['info', 'Audit finished.'],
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
const STAGES = new Set(['resolve', 'tree', 'files', 'ci', 'inspection', 'review', 'preflight', 'inventory', 'planning', 'controls', 'trials', 'judging', 'regressions', 'validation', 'complete']);
const CODES = new Set(['REVIEW_CLEANUP', 'REVIEW_IDENTITY', 'ENOENT', 'EACCES', 'EPERM', 'ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND', 'ABORT_ERR']);

// Only fixed messages and allowlisted metadata enter diagnostics: never error text, paths, prompts, or command output.
export function createDiagnostics(limit = 500) {
  const entries = []; let dropped = 0;
  return {
    record(event, { run, stage, code, status } = {}) {
      if (!Object.hasOwn(EVENTS, event)) throw new Error('Unknown diagnostic event.');
      const [level, message] = EVENTS[event];
      const entry = { time: new Date().toISOString(), level, event, message };
      if (Number.isSafeInteger(run) && run > 0) entry.run = run;
      if (STAGES.has(stage)) entry.stage = stage;
      if (CODES.has(code)) entry.code = code;
      if (Number.isInteger(status) && status >= 400 && status <= 599) entry.status = status;
      entries.push(entry); if (entries.length > limit) { entries.shift(); dropped++; }
    },
    snapshot: () => ({ entries: entries.map(entry => ({ ...entry })), dropped, limit }),
    clear() { entries.length = 0; dropped = 0; this.record('logs.cleared'); },
  };
}
