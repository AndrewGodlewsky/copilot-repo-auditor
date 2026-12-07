import { readFile, readdir, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { VERSION, RELEASES } from '../src/releases.mjs';
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const plugin = JSON.parse(await readFile('plugin.json', 'utf8'));
const marketplace = JSON.parse(await readFile('.github/plugin/marketplace.json', 'utf8'));
assert.equal(plugin.version, pkg.version); assert.equal(marketplace.plugins[0].version, pkg.version);
assert.equal(VERSION, pkg.version);
assert.equal(new Set(RELEASES.map(r => r.version)).size, RELEASES.length);
const changelog = await readFile('CHANGELOG.md', 'utf8');
for (const release of RELEASES) { assert.ok(release.summary.trim()); assert.ok(changelog.includes(`## ${release.version}`)); assert.ok(changelog.includes(release.summary)); }
assert.equal(plugin.name, pkg.name); assert.equal(marketplace.plugins[0].name, pkg.name);
assert.equal(plugin.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
for (const file of ['com.github.copilot/extensions/repo-auditor/extension.mjs', plugin.extensions['com.github.copilot'].logo, 'panel/index.html', 'README.md']) await access(file);
async function check(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await check(path);
    else if (/\.(mjs|js)$/.test(path)) execFileSync(process.execPath, ['--check', path], { stdio: 'pipe', windowsHide: true });
  }
}
for (const directory of ['src', 'scripts', 'tests', 'panel', 'com.github.copilot']) await check(directory);
const readme = await readFile('README.md', 'utf8');
const referencedImages = new Set();
for (const match of readme.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
  if (!match[1].startsWith('https://')) {
    await access(match[1]);
    referencedImages.add(match[1].replace(/^\.\//, ''));
  }
}
for (const entry of await readdir('docs/images', { withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const rel = `docs/images/${entry.name}`;
  assert.ok(referencedImages.has(rel), `Orphan image not referenced in README.md: ${rel}`);
}
console.log('Manifest versions, entry points, JavaScript syntax, and README screenshot paths are valid.');
