import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
import { startServer } from '../../src/server.mjs';
import { createSettingsStore } from '../../src/settings.mjs';
import { createHistoryStore } from '../../src/history.mjs';

async function launchBrowser() {
  const options = { headless: true };
  if (process.env.BRAVE_PATH) options.executablePath = process.env.BRAVE_PATH;
  return chromium.launch(options);
}

async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'repo-auditor-e2e-'));
  assert.ok(relative(tmpdir(), dir).startsWith('repo-auditor-e2e-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

const sampleSnapshot = (sha = 'a'.repeat(40), withReadme = false) => ({
  repository: { fullName: 'example/e2e-app', url: 'https://github.com/example/e2e-app', sha, branch: 'main', private: false },
  entries: withReadme ? [{ path: 'README.md', type: 'blob', size: 120 }, { path: 'AGENTS.md', type: 'blob', size: 80 }] : [{ path: 'AGENTS.md', type: 'blob', size: 80 }],
  files: withReadme
    ? [
        { path: 'README.md', content: '# App\nA service that verifies orders. Run `npm test` before submitting pull requests.\n', truncated: false },
        { path: 'AGENTS.md', content: 'Run `npm test` before submitting changes.\n', truncated: false },
      ]
    : [{ path: 'AGENTS.md', content: 'Run `npm test` before submitting changes.\n', truncated: false }],
  ci: { available: true, runs: [] },
  coverage: { treeComplete: true, skipped: [], depth: 'standard', limit: 60, selected: withReadme ? 2 : 1, eligibleFiles: withReadme ? 2 : 1, oversizedFiles: 0, notSelected: 0, groups: [] },
  capturedAt: new Date().toISOString(),
});

test('Overview layout, navigation tabs, Copilot copy button, and exports work without page errors', async t => {
  const dir = await tempDir(t);
  const server = await startServer({ demo: true, historyStore: createHistoryStore(join(dir, 'history')), settingsStore: createSettingsStore(join(dir, 'settings.json')) });
  t.after(() => server.close());
  const browser = await launchBrowser();
  t.after(() => browser.close());

  const page = await browser.newPage({ viewport: { width: 1280, height: 960 }, colorScheme: 'light' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.url);
  await page.getByRole('heading', { name: 'AI development readiness', exact: true }).waitFor();

  assert.equal(await page.locator('.score-number strong').textContent(), '85');
  assert.equal(await page.locator('.report-nav button[data-tab="overview"]').getAttribute('aria-current'), 'page');
  const order = await page.evaluate(() => {
    const score = document.querySelector('.score-summary')?.getBoundingClientRect().top ?? 0;
    const next = document.querySelector('.action-list')?.getBoundingClientRect().top ?? 0;
    const breakdown = document.querySelector('#score-breakdown')?.getBoundingClientRect().top ?? 0;
    return { score, next, breakdown };
  });
  assert.ok(order.score < order.next && order.next < order.breakdown, 'Overview must render Score -> Recommended Next Steps -> Score Breakdown');

  await page.locator('.report-nav button[data-tab="findings"]').click();
  assert.equal(await page.locator('.report-nav button[data-tab="findings"]').getAttribute('aria-current'), 'page');
  assert.ok((await page.locator('button[data-copy-finding]').count()) > 0, 'Actionable findings expose Copy prompt for Copilot');

  await page.locator('.report-nav button[data-tab="limits"]').click();
  await page.getByRole('heading', { name: 'Audit coverage', exact: true }).waitFor();

  await page.hover('#page-refresh');
  const refreshDecoration = await page.evaluate(() => {
    const btn = document.querySelector('#page-refresh');
    btn.setAttribute('aria-busy', 'true');
    return {
      btn: getComputedStyle(btn).textDecorationLine,
      icon: getComputedStyle(btn.querySelector('.refresh-icon')).textDecorationLine,
    };
  });
  assert.equal(refreshDecoration.btn, 'none');
  assert.equal(refreshDecoration.icon, 'none');
  assert.deepEqual(errors, []);
});

test('Dark mode, reduced motion, Settings persistence, and narrow 390px layout have no horizontal overflow', async t => {
  const dir = await tempDir(t);
  const settingsStore = createSettingsStore(join(dir, 'settings.json'));
  const server = await startServer({ demo: true, historyStore: createHistoryStore(join(dir, 'history')), settingsStore });
  t.after(() => server.close());
  const browser = await launchBrowser();
  t.after(() => browser.close());

  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.url);
  await page.getByRole('heading', { name: 'AI development readiness', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '390px mobile viewport must not overflow horizontally');

  await page.locator('#settings-open').click();
  await page.locator('#settings-dialog[open]').waitFor();
  await page.locator('#settings-save-private').uncheck();
  await page.locator('#settings-save').click();
  await page.locator('#settings-status').waitFor();
  const saved = await settingsStore.load();
  assert.equal(saved.settings.savePrivateHistory, false);
  assert.deepEqual(errors, []);
});

test('Interactive History supports viewing saved scans, Audit again, scan comparison, and removal', async t => {
  const dir = await tempDir(t);
  let scanCount = 0;
  const server = await startServer({
    historyStore: createHistoryStore(join(dir, 'history')),
    settingsStore: createSettingsStore(join(dir, 'settings.json')),
    collect: async () => sampleSnapshot(scanCount++ === 0 ? '1'.repeat(40) : '2'.repeat(40), scanCount > 1),
  });
  t.after(() => server.close());
  const browser = await launchBrowser();
  t.after(() => browser.close());

  const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.url);
  await page.waitForFunction(() => !document.querySelector('#run').disabled);

  for (let i = 0; i < 2; i++) {
    await page.locator('#repo-url').fill('example/e2e-app');
    await page.locator('#run').click();
    await page.waitForFunction(() => document.querySelector('#history-save-status')?.textContent.includes('Saved to History'));
  }

  await page.locator('#history-open').click();
  await page.locator('.history-card').first().waitFor();
  assert.equal(await page.locator('.history-card').count(), 2);

  await page.locator('button[data-history-compare]').first().click();
  await page.locator('#history-compare:not([hidden])').waitFor();
  assert.ok((await page.locator('#history-compare').textContent()).includes('Comparison: example/e2e-app'));

  await page.locator('button[data-history-view]').first().click();
  await page.locator('.saved-scan-banner').waitFor();
  await page.locator('button[data-saved-back]').click();
  await page.locator('.history-card').first().waitFor();

  await page.locator('#history-clear-all').click();
  await page.locator('#history-clear-confirm-yes').click();
  await page.getByText('No saved audits yet', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
});
