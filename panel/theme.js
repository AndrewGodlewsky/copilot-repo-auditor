import { $ } from './dom.js';
export function setupTheme({ api, onSaved, onError }) {
  const system = matchMedia('(prefers-color-scheme: dark)'), root = document.documentElement;
  const button = $('#theme-toggle');
  let preference = 'system', saving = false, initialized = false;
  function apply(theme) {
    initialized = true;
    preference = theme;
    const dark = theme === 'dark' || theme === 'system' && system.matches;
    root.dataset.theme = dark ? 'dark' : 'light';
    button.setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} mode`);
    button.title = `${theme === 'system' ? 'Following system. ' : ''}Switch to ${dark ? 'light' : 'dark'} mode`;
    button.querySelector('span').textContent = dark ? 'Light mode' : 'Dark mode';
    button.disabled = saving;
  }
  system.addEventListener('change', () => { if (initialized) apply(preference); });
  button.addEventListener('click', async () => {
    saving = true; button.disabled = true;
    try {
      const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      const current = await api('settings');
      const result = await api('settings', { ...current.settings, theme });
      onSaved(result.settings); apply(result.settings.theme);
    } catch (error) { onError(`Color theme could not be saved. ${error.message}`); }
    finally { saving = false; button.disabled = false; }
  });
  return { apply };
}
