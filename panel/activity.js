const $ = selector => document.querySelector(selector);
const text = (selector, value) => { const element = $(selector); if (element.textContent !== value) element.textContent = value; };
let tickTimer, activeStart = 0;

function updateElapsed() {
  const seconds = Math.max(0, Math.floor((Date.now() - activeStart) / 1000));
  text('#work-elapsed', Number.isFinite(seconds) ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} elapsed` : '');
}
function stopTimer() { clearInterval(tickTimer); tickTimer = undefined; activeStart = 0; }

export function renderActivity(state) {
  const busy = ['inspecting', 'reviewing'].includes(state.phase);
  $('#work-status').hidden = !busy;
  $('#activity').hidden = busy;
  text('#activity', state.message);
  if (!busy) { $('#work-status').classList.remove('working'); stopTimer(); return; }
  $('#work-status').classList.add('working');
  const reviewing = state.phase === 'reviewing';
  const followup = reviewing && state.report?.review.attempts > 1;
  const stopping = state.message === 'Stopping active work and cleaning up';
  text('#work-title', stopping ? 'Stopping and cleaning up' : followup ? 'Completing missing AI assessments' : reviewing ? 'AI review is in progress' : 'Inspecting your repository');
  text('#work-detail', stopping ? 'Waiting for active work to stop. Validated results will stay available.' : followup ? 'One targeted follow-up is running for missing or rejected assessments. Validated results stay available.' : reviewing ? 'Initial findings are ready to explore. Copilot is assessing instructions, context, and tests; the score may still change.' : 'Reading the pinned files and available CI evidence. Repository code is not being run.');
  text('#work-message', state.message);
  if (state.runStartedAt && activeStart !== state.runStartedAt) {
    stopTimer(); activeStart = state.runStartedAt;
    tickTimer = setInterval(updateElapsed, 1000);
  }
  updateElapsed();
  $('#work-steps').hidden = stopping;
  $('#step-inspect').dataset.state = reviewing ? 'done' : 'active';
  $('#step-review').dataset.state = reviewing ? 'active' : 'pending';
  $('#step-review').hidden = !state.runIncludesAI;
  text('#step-inspect', reviewing ? 'File & CI inspection complete' : 'File & CI inspection');
  text('#step-review', followup ? 'AI review · follow-up' : 'AI content review');
  $('#work-coverage').hidden = !followup;
  if (followup) {
    const r = state.report.review;
    text('#work-coverage', r.checklistTotal ? `${r.scoreReturned} / ${r.scoreTotal} scoring responses and ${r.checklistReturned} / ${r.checklistTotal} analysis responses received.` : `${r.scoreReturned} / ${r.scoreTotal} scoring responses and ${r.riskReturned ?? 0} / ${r.riskTotal ?? 0} risk responses received.`);
  }
}

export function disconnectActivity() {
  stopTimer();
  $('#work-status').classList.remove('working');
  if (!$('#work-status').hidden) {
    text('#work-title', 'Progress connection lost');
    text('#work-detail', 'The current stage cannot be confirmed. Close and reopen the plugin to reconnect.');
    text('#work-message', 'Updates paused'); text('#work-elapsed', '');
    $('#work-steps').hidden = true; $('#work-coverage').hidden = true;
  }
}
