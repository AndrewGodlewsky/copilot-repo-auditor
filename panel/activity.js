const $ = selector => document.querySelector(selector);
const text = (selector, value) => { const element = $(selector); if (element.textContent !== value) element.textContent = value; };

export function renderActivity(state) {
  const busy = ['inspecting', 'reviewing', 'experimenting'].includes(state.phase);
  $('#work-status').hidden = !busy;
  $('#activity').hidden = busy;
  text('#activity', state.message);
  if (!busy) return;
  $('#work-status').classList.add('working');
  const reviewing = state.phase === 'reviewing', experiment = state.phase === 'experimenting';
  const followup = reviewing && state.report?.review.attempts > 1;
  const stopping = state.message === 'Stopping active work and cleaning up';
  text('#work-title', stopping ? 'Stopping and cleaning up' : experiment ? 'Running your context experiment' : followup ? 'Completing missing AI assessments' : reviewing ? 'AI review is in progress' : 'Inspecting your repository');
  text('#work-detail', stopping ? 'Waiting for active work to stop. Validated results will stay available.' : experiment ? 'Isolated trials and blinded judging can take tens of minutes. You can follow each stage below.' : followup ? 'One targeted follow-up is running. Validated assessments stay available while Copilot fills in omitted answers.' : reviewing ? 'Initial findings are ready to explore. Copilot is assessing instructions, context, and tests; the score may still change.' : 'Reading the pinned files and available CI evidence. Repository code is not being run.');
  text('#work-message', state.message);
  const seconds = Math.max(0, Math.floor((Date.now() - state.runStartedAt) / 1000));
  text('#work-elapsed', Number.isFinite(seconds) ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} elapsed` : '');
  $('#work-steps').hidden = experiment || stopping;
  $('#step-inspect').dataset.state = reviewing ? 'done' : 'active';
  $('#step-review').dataset.state = reviewing ? 'active' : 'pending';
  $('#step-review').hidden = !state.runIncludesAI;
  text('#step-inspect', reviewing ? 'File & CI inspection complete' : 'File & CI inspection');
  text('#step-review', followup ? 'AI review · follow-up' : 'AI content review');
  $('#work-coverage').hidden = !followup;
  if (followup) text('#work-coverage', `${state.report.review.scoreReturned} / 6 scoring responses and ${state.report.review.checklistReturned} / 62 checklist responses received.`);
}

export function disconnectActivity() {
  $('#work-status').classList.remove('working');
  if (!$('#work-status').hidden) {
    text('#work-title', 'Progress connection lost');
    text('#work-detail', 'The current stage cannot be confirmed. Close and reopen the plugin to reconnect.');
    text('#work-message', 'Updates paused'); text('#work-elapsed', '');
    $('#work-steps').hidden = true; $('#work-coverage').hidden = true;
  }
}
