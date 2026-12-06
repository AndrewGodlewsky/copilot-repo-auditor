export const DEFAULT_PREFERENCES = Object.freeze({ defaultModel: '', judgeModel: '', includeCopilot: true, dockerImage: 'node:24-bookworm-slim', textSize: 'standard', defaultView: 'overview', findingDetails: 'first-two', reduceMotion: false, theme: 'system' });
export function validatePreferences(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !Object.hasOwn(DEFAULT_PREFERENCES, key))) throw new Error('Unknown or invalid plugin setting.');
  const result = { ...DEFAULT_PREFERENCES, ...value };
  for (const key of ['defaultModel', 'judgeModel']) if (typeof result[key] !== 'string' || result[key] && !/^[a-z0-9][a-z0-9._:+/-]{0,127}$/i.test(result[key])) throw new Error('Choose a valid Copilot model.');
  if (result.defaultModel && result.defaultModel === result.judgeModel) throw new Error('The default model and judge model must be different. Choose Automatic for the judge or select another model.');
  if (typeof result.includeCopilot !== 'boolean') throw new Error('The Copilot review default must be on or off.');
  if (typeof result.dockerImage !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._/@:-]{0,200}$/.test(result.dockerImage)) throw new Error('Enter a valid local Docker image name, tag, or digest.');
  if (!['small', 'standard', 'large', 'extra-large'].includes(result.textSize)) throw new Error('Choose a supported text size.');
  if (result.defaultView === 'score') result.defaultView = 'overview';
  if (!['overview', 'findings', 'limits', 'readiness'].includes(result.defaultView)) throw new Error('Choose a supported default report view.');
  if (!['collapsed', 'first-two', 'expanded'].includes(result.findingDetails)) throw new Error('Choose how finding details should open.');
  if (typeof result.reduceMotion !== 'boolean') throw new Error('Reduced motion must be on or off.');
  if (!['system', 'light', 'dark'].includes(result.theme)) throw new Error('Choose System, Light, or Dark for the color theme.');
  return result;
}
export function preferredModels(preferences, models) {
  const ids = models.map(model => model.id);
  return {
    audit: preferences.defaultModel || ids[0] || '',
    actor: preferences.defaultModel || ids.find(id => id !== preferences.judgeModel) || '',
    judge: preferences.judgeModel || ids.find(id => id !== (preferences.defaultModel || ids[0])) || '',
  };
}
