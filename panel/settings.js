import { DEFAULT_PREFERENCES } from './preferences.mjs';
const $ = selector => document.querySelector(selector);
export function modelOptions(select, models, value, automatic = false) {
  select.replaceChildren();
  if (automatic) select.add(new Option('Automatic', ''));
  for (const model of models) select.add(new Option(model.name || model.id, model.id));
  if (value && !models.some(model => model.id === value)) {
    const option = new Option(`${value} (unavailable)`, value); option.disabled = true; select.add(option);
  }
  if (!automatic && !value) { const option = new Option(models.length ? 'Choose a model' : 'Available in Copilot desktop', ''); option.disabled = true; select.add(option); }
  select.value = value;
}
export function setupSettings({ api, onSaved }) {
  const dialog = $('#settings-dialog'); let models = [], saving = false, openGen = 0, statusTimer;
  const error = text => { $('#settings-error').textContent = text; $('#settings-error').hidden = !text; };
  const fill = preferences => {
    modelOptions($('#settings-model'), models, preferences.defaultModel, true);
    $('#settings-ai').checked = preferences.includeCopilot;
    $('#settings-depth').value = preferences.inspectionDepth;
    $('#settings-save-private').checked = preferences.savePrivateHistory !== false;
    const ghesInput = $('#settings-ghes-hosts');
    if (ghesInput) ghesInput.value = (preferences.allowedGitHubHosts || []).join(', ');
    $('#settings-text-size').value = preferences.textSize; $('#settings-view').value = preferences.defaultView;
    $('#settings-details').value = preferences.findingDetails; $('#settings-motion').checked = preferences.reduceMotion;
    $('#settings-theme').value = preferences.theme;
  };
  const controls = (loading, writing = false) => {
    $('#settings-fields').disabled = loading; $('#settings-save').disabled = loading; $('#settings-reset').disabled = loading;
    $('#settings-cancel').disabled = writing; $('#settings-close').disabled = writing;
  };
  $('#settings-open').addEventListener('click', async () => {
    const gen = ++openGen;
    error(''); $('#settings-note').textContent = 'Loading saved preferences…'; controls(true); dialog.showModal();
    try {
      const result = await api('settings');
      if (gen !== openGen || !dialog.open) return;
      fill(result.settings); $('#settings-note').textContent = result.warning || (models.length ? '' : 'Model choices are available when connected to Copilot desktop. Saved model choices are kept.'); controls(false);
    } catch (e) { if (gen === openGen && dialog.open) { error(e.message); $('#settings-note').textContent = 'Close settings and try again.'; } }
  });
  for (const id of ['settings-close', 'settings-cancel']) $(`#${id}`).addEventListener('click', () => { openGen++; dialog.close(); });
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); else openGen++; });
  $('#settings-reset').addEventListener('click', () => { fill(DEFAULT_PREFERENCES); error(''); $('#settings-note').textContent = 'Built-in defaults restored in this form. Save to keep them, or Cancel to discard.'; });
  $('#settings-form').addEventListener('submit', async event => {
    event.preventDefault(); error(''); saving = true; controls(true, true);
    try {
      const ghesRaw = $('#settings-ghes-hosts')?.value || '';
      const allowedGitHubHosts = ghesRaw.split(',').map(s => s.trim()).filter(Boolean);
      const result = await api('settings', { defaultModel: $('#settings-model').value, includeCopilot: $('#settings-ai').checked, inspectionDepth: $('#settings-depth').value, savePrivateHistory: $('#settings-save-private').checked, allowedGitHubHosts, textSize: $('#settings-text-size').value, defaultView: $('#settings-view').value, findingDetails: $('#settings-details').value, reduceMotion: $('#settings-motion').checked, theme: $('#settings-theme').value });
      onSaved(result.settings); dialog.close(); $('#settings-status').textContent = 'Settings saved. Reading preferences applied; run defaults apply to your next run.'; $('#settings-status').hidden = false;
      clearTimeout(statusTimer); statusTimer = setTimeout(() => { $('#settings-status').hidden = true; }, 6000);
    } catch (e) { error(e.message); }
    finally { saving = false; controls(false); }
  });
  return {
    setModels(value) {
      models = value;
      if (dialog.open) modelOptions($('#settings-model'), models, $('#settings-model').value, true);
    },
  };
}
