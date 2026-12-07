import { readFile, readdir, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { VERSION, RELEASES } from '../src/releases.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const fromRoot = (...parts) => join(root, ...parts);

const pkg = JSON.parse(await readFile(fromRoot('package.json'), 'utf8'));
const lock = JSON.parse(await readFile(fromRoot('package-lock.json'), 'utf8'));
const plugin = JSON.parse(await readFile(fromRoot('plugin.json'), 'utf8'));
const marketplace = JSON.parse(await readFile(fromRoot('.github/plugin/marketplace.json'), 'utf8'));

assert.equal(lock.version, pkg.version, 'package-lock.json version must match package.json');
assert.equal(lock.packages?.['']?.version, pkg.version, 'package-lock.json root package version must match package.json');
assert.equal(plugin.version, pkg.version);
assert.equal(marketplace.plugins[0].version, pkg.version);
assert.equal(VERSION, pkg.version);
assert.equal(new Set(RELEASES.map(r => r.version)).size, RELEASES.length);

const changelog = await readFile(fromRoot('CHANGELOG.md'), 'utf8');
for (const release of RELEASES) {
  assert.ok(release.summary.trim());
  assert.ok(changelog.includes(`## ${release.version}`));
  assert.ok(changelog.includes(release.summary));
}

assert.equal(plugin.name, pkg.name);
assert.equal(marketplace.plugins[0].name, pkg.name);
assert.equal(plugin.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');

for (const file of ['com.github.copilot/extensions/repo-auditor/extension.mjs', plugin.extensions['com.github.copilot'].logo, 'panel/index.html', 'README.md']) {
  await access(fromRoot(file));
}

async function checkSyntax(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await checkSyntax(path);
    else if (/\.(mjs|js)$/.test(path)) execFileSync(process.execPath, ['--check', path], { stdio: 'pipe', windowsHide: true });
  }
}
for (const directory of ['src', 'scripts', 'tests', 'panel', 'com.github.copilot']) {
  await checkSyntax(fromRoot(directory));
}

const readme = await readFile(fromRoot('README.md'), 'utf8');
const referencedImages = new Set();
for (const match of readme.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
  if (!match[1].startsWith('https://')) {
    await access(fromRoot(match[1]));
    referencedImages.add(match[1].replace(/^\.\//, ''));
  }
}
for (const entry of await readdir(fromRoot('docs/images'), { withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const rel = `docs/images/${entry.name}`;
  assert.ok(referencedImages.has(rel), `Orphan image not referenced in README.md: ${rel}`);
}

const mdFiles = [fromRoot('README.md')];
for (const entry of await readdir(fromRoot('docs'), { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.md')) mdFiles.push(fromRoot('docs', entry.name));
}
for (const mdFile of mdFiles) {
  const text = await readFile(mdFile, 'utf8');
  for (const match of text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = match[1];
    if (/^(?:https?:|mailto:|#)/i.test(target)) continue;
    const clean = target.split('#')[0];
    if (!clean) continue;
    await access(resolve(dirname(mdFile), clean));
  }
}

console.log('Manifest versions, lockfile, entry points, JavaScript syntax, markdown links, and README screenshots are valid.');
