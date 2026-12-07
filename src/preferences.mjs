import { MODEL_ID_PATTERN } from './shared-html.mjs';
export const INSPECTION_DEPTHS = Object.freeze({ standard: 60, deep: 180 });
export const DEFAULT_PREFERENCES = Object.freeze({ defaultModel: '', includeCopilot: true, inspectionDepth: 'standard', savePrivateHistory: true, allowedGitHubHosts: Object.freeze([]), textSize: 'standard', defaultView: 'overview', findingDetails: 'first-two', reduceMotion: false, theme: 'system' });
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export function validateGitHubHost(value) {
  if (typeof value !== 'string') throw new Error('Enter valid GitHub Enterprise hostnames.');
  const host = value.trim().toLowerCase();
  if (!host || host.length > 253 || host === 'localhost' || /^\d+(?:\.\d+){3}$/.test(host) || host.includes(':')) throw new Error('Enter valid GitHub Enterprise hostnames without scheme, port, or IP literals.');
  const labels = host.split('.');
  if (labels.length < 2 || !labels.every(label => HOST_LABEL.test(label))) throw new Error('Enter valid GitHub Enterprise hostnames (for example, github.corp.example.com).');
  return host;
}
export function validatePreferences(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !Object.hasOwn(DEFAULT_PREFERENCES, key))) throw new Error('Unknown or invalid plugin setting.');
  const result = { ...DEFAULT_PREFERENCES, ...value };
  if (typeof result.defaultModel !== 'string' || result.defaultModel && !MODEL_ID_PATTERN.test(result.defaultModel)) throw new Error('Choose a valid Copilot model.');
  if (typeof result.includeCopilot !== 'boolean') throw new Error('The Copilot review default must be on or off.');
  if (typeof result.savePrivateHistory !== 'boolean') throw new Error('The private history preference must be on or off.');
  if (!Array.isArray(result.allowedGitHubHosts) || result.allowedGitHubHosts.length > 10) throw new Error('Configure up to 10 GitHub Enterprise hostnames.');
  result.allowedGitHubHosts = [...new Set(result.allowedGitHubHosts.map(validateGitHubHost).filter(host => host !== 'github.com'))];
  if (!Object.hasOwn(INSPECTION_DEPTHS, result.inspectionDepth)) throw new Error('Choose Standard or Deep file inspection.');
  if (!['small', 'standard', 'large', 'extra-large'].includes(result.textSize)) throw new Error('Choose a supported text size.');
  if (result.defaultView === 'score') result.defaultView = 'overview';
  if (result.defaultView === 'readiness') result.defaultView = 'findings';
  if (!['overview', 'findings', 'limits'].includes(result.defaultView)) throw new Error('Choose a supported default report view.');
  if (!['collapsed', 'first-two', 'expanded'].includes(result.findingDetails)) throw new Error('Choose how finding details should open.');
  if (typeof result.reduceMotion !== 'boolean') throw new Error('Reduced motion must be on or off.');
  if (!['system', 'light', 'dark'].includes(result.theme)) throw new Error('Choose System, Light, or Dark for the color theme.');
  return result;
}
export function preferredModels(preferences, models) {
  const ids = models.map(model => model.id);
  return {
    audit: preferences.defaultModel || ids[0] || '',
  };
}
