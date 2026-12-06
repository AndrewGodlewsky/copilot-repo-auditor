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
  const dialog = $('#settings-dialog'); let models = [], saving = false;
  const error = text => { $('#settings-error').textContent = text; $('#settings-error').hidden = !text; };
  const fill = preferences => {
    modelOptions($('#settings-model'), models, preferences.defaultModel, true);
    modelOptions($('#settings-judge'), models, preferences.judgeModel, true);
    $('#settings-ai').checked = preferences.includeCopilot; $('#settings-image').value = preferences.dockerImage;
    $('#settings-text-size').value = preferences.textSize; $('#settings-view').value = preferences.defaultView;
    $('#settings-details').value = preferences.findingDetails; $('#settings-motion').checked = preferences.reduceMotion;
    $('#settings-theme').value = preferences.theme;
  };
  const controls = (loading, writing = false) => {
    $('#settings-fields').disabled = loading; $('#settings-save').disabled = loading; $('#settings-reset').disabled = loading;
    $('#settings-cancel').disabled = writing; $('#settings-close').disabled = writing;
  };
  $('#settings-open').addEventListener('click', async () => {
    error(''); $('#settings-note').textContent = 'Loading saved preferences…'; controls(true); dialog.showModal();
    try { const result = await api('settings'); fill(result.settings); $('#settings-note').textContent = result.warning || (models.length ? '' : 'Model choices are available when connected to Copilot desktop. Saved model choices are kept.'); controls(false); }
    catch (e) { error(e.message); $('#settings-note').textContent = 'Close settings and try again.'; }
  });
  for (const id of ['settings-close', 'settings-cancel']) $(`#${id}`).addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  $('#settings-reset').addEventListener('click', () => { fill(DEFAULT_PREFERENCES); error(''); $('#settings-note').textContent = 'Built-in defaults restored in this form. Save to keep them, or Cancel to discard.'; });
  $('#settings-form').addEventListener('submit', async event => {
    event.preventDefault(); error(''); saving = true; controls(true, true);
    try {
      const result = await api('settings', { defaultModel: $('#settings-model').value, judgeModel: $('#settings-judge').value, includeCopilot: $('#settings-ai').checked, dockerImage: $('#settings-image').value.trim(), textSize: $('#settings-text-size').value, defaultView: $('#settings-view').value, findingDetails: $('#settings-details').value, reduceMotion: $('#settings-motion').checked, theme: $('#settings-theme').value });
      onSaved(result.settings); dialog.close(); $('#settings-status').textContent = 'Settings saved. Reading preferences applied; run defaults apply to your next run.'; $('#settings-status').hidden = false;
    } catch (e) { error(e.message); }
    finally { saving = false; controls(false); }
  });
  return {
    setModels(value) {
      models = value;
      if (dialog.open) for (const id of ['settings-model', 'settings-judge']) modelOptions($(`#${id}`), models, $(`#${id}`).value, true);
    },
  };
}
