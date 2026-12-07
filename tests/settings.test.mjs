import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSettingsStore } from '../src/settings.mjs';
import { DEFAULT_PREFERENCES, validatePreferences, preferredModels } from '../src/preferences.mjs';

test('settings persist across store instances and invalid updates preserve the saved file', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'auditor-settings-test-')); t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'settings.json'), store = createSettingsStore(path);
  assert.deepEqual((await store.load()).settings, DEFAULT_PREFERENCES);
  const settings = { ...DEFAULT_PREFERENCES, defaultModel: 'model-a', inspectionDepth: 'deep', includeCopilot: false, textSize: 'extra-large', defaultView: 'findings', findingDetails: 'expanded', reduceMotion: true, theme: 'dark' };
  await store.save(settings);
  assert.deepEqual((await createSettingsStore(path).load()).settings, settings);
  assert.throws(() => store.save({ ...settings, defaultModel: 'bad model' }));
  assert.deepEqual((await store.load()).settings, settings);
  await writeFile(path, '{invalid');
  assert.match((await store.load()).warning, /could not be read/);
  assert.equal(await readFile(path, 'utf8'), '{invalid');
  await store.save(DEFAULT_PREFERENCES); assert.equal((await store.load()).warning, '');
});
test('preferences reject unknown keys, malformed values, and removed experiment settings', () => {
  for (const value of [null, [], { includeCopilot: 'false' }, { defaultModel: 'bad model' }, { judgeModel: 'retired' }, { execute: true }, { dockerImage: '' }, { textSize: 'giant' }, { defaultView: 'unknown' }, { findingDetails: true }, { reduceMotion: 'true' }, { theme: 'invalid' }]) assert.throws(() => validatePreferences(value));
});

test('settings from older versions acquire reading defaults without losing model choices', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'auditor-settings-migrate-')); t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'settings.json');
  await writeFile(path, JSON.stringify({ version: 1, defaultModel: 'model-a', judgeModel: '', includeCopilot: false, dockerImage: 'custom:latest' }));
  const loaded = await createSettingsStore(path).load();
  assert.equal(loaded.warning, ''); assert.equal(loaded.settings.defaultModel, 'model-a'); assert.equal(loaded.settings.includeCopilot, false);
  assert.equal(loaded.settings.textSize, 'standard'); assert.equal(loaded.settings.findingDetails, 'first-two');
  assert.equal(loaded.settings.theme, 'system'); assert.equal(loaded.settings.inspectionDepth, 'standard');
  assert.equal(validatePreferences({ defaultView: 'readiness' }).defaultView, 'findings');
  assert.throws(() => validatePreferences({ inspectionDepth: 'unlimited' }));
  assert.equal(Object.hasOwn(loaded.settings, 'judgeModel'), false); assert.equal(Object.hasOwn(loaded.settings, 'dockerImage'), false);
});
test('automatic review models use availability while missing saved models are never silently replaced', () => {
  const models = [{ id: 'first' }, { id: 'second' }];
  assert.deepEqual(preferredModels(DEFAULT_PREFERENCES, models), { audit: 'first' });
  assert.deepEqual(preferredModels({ ...DEFAULT_PREFERENCES, defaultModel: 'missing' }, models), { audit: 'missing' });
});

test('a saved score breakdown preference opens the combined overview without losing other settings', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'auditor-settings-score-view-')); t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'settings.json');
  await writeFile(path, JSON.stringify({ version: 1, ...DEFAULT_PREFERENCES, defaultView: 'score', defaultModel: 'model-a', textSize: 'large' }));
  const loaded = await createSettingsStore(path).load();
  assert.equal(loaded.warning, '');
  assert.deepEqual(loaded.settings, { ...DEFAULT_PREFERENCES, defaultView: 'overview', defaultModel: 'model-a', textSize: 'large' });
});
test('a failed write reports an error and the save queue can recover', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'auditor-settings-error-')); t.after(() => rm(directory, { recursive: true, force: true }));
  const blocked = join(directory, 'parent'); await writeFile(blocked, 'preserve this file');
  const store = createSettingsStore(join(blocked, 'settings.json'));
  await assert.rejects(store.save(DEFAULT_PREFERENCES), /could not be saved/);
  assert.equal(await readFile(blocked, 'utf8'), 'preserve this file');
  await rm(blocked); await store.save(DEFAULT_PREFERENCES);
  assert.deepEqual((await store.load()).settings, DEFAULT_PREFERENCES);
});

test('savePrivateHistory preference validates and oversized settings files are rejected safely', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'auditor-settings-size-')); t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'settings.json'), store = createSettingsStore(path);
  assert.equal(validatePreferences({ savePrivateHistory: false }).savePrivateHistory, false);
  assert.throws(() => validatePreferences({ savePrivateHistory: 'no' }));
  await writeFile(path, JSON.stringify({ version: 1, pad: 'x'.repeat(5000) }));
  const loaded = await store.load();
  assert.match(loaded.warning, /could not be read/);
  assert.deepEqual(loaded.settings, DEFAULT_PREFERENCES);
});
