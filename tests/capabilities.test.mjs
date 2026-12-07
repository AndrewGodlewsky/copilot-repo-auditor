import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectCapabilities } from '../src/capabilities.mjs';

const fixture = (contents = {}, extra = {}) => ({ repository: { url: 'https://github.com/a/b', sha: 'a'.repeat(40) }, entries: Object.keys(contents).map(path => ({ path, type: 'blob' })), files: Object.entries(contents).map(([path, content]) => ({ path, content, truncated: false })), coverage: { treeComplete: true, skipped: [] }, ci: { available: true, runs: [] }, ...extra });
const pkg = value => JSON.stringify(value, null, 2);
const nodeTest = "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('adds values', () => { assert.equal(1 + 1, 2); });";
const workflow = 'name: Checks\non: push\njobs:\n  checks:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Run tests\n        run: npm test\n';
const good = () => fixture({
  'README.md': '# Calculator\nComputes invoice totals with integer cents.\n\n## Setup\nRun `npm install` to install dependencies.\n\n## Development\nRun `npm test` before submitting changes. Keep amounts in integer cents.',
  'package.json': pkg({ name: 'calculator', engines: { node: '>=22' }, scripts: { test: 'node --test', lint: 'eslint .' }, devDependencies: { eslint: '9.0.0' } }),
  'package-lock.json': pkg({ name: 'calculator', lockfileVersion: 3, packages: { '': { devDependencies: { eslint: '9.0.0' } }, 'node_modules/eslint': { version: '9.0.0', integrity: 'sha512-example' } } }),
  'tests/add.test.mjs': nodeTest,
  '.github/workflows/test.yml': workflow,
});

test('recognized configuration has exact citations without claiming execution', () => {
  const checks = inspectCapabilities(good());
  for (const id of ['instruction-entry', 'readme', 'build-manifest', 'runtime-version', 'lockfile', 'setup-command', 'test-files', 'test-command', 'static-checks', 'ci-workflow', 'contribution-guide']) {
    assert.equal(checks[id].status, 'pass', `${id}: ${checks[id].reason}`);
    assert.ok(checks[id].evidence.every(e => Number.isInteger(e.line) && e.line > 0 && e.url.endsWith(`#L${e.line}`)), id);
  }
  assert.equal(checks['test-files'].evidence[0].line, 3);
  assert.equal(checks['test-command'].evidence[0].line, 7);
  assert.equal(checks['ci-health'].status, 'unknown');
});

test('the structural no-op counterexample earns no document, test or validation credit', () => {
  const checks = inspectCapabilities(fixture({ 'README.md': '# Example\nTODO', 'AGENTS.md': '# Instructions\nTODO', 'CONTRIBUTING.md': 'TODO', 'package.json': pkg({ scripts: { test: 'node -e "console.log(1)"', lint: 'node -e "console.log(1)"' } }), 'tests/unit.test.js': "test('placeholder', () => {});", '.github/workflows/test.yml': 'jobs: {}' }));
  for (const id of ['readme', 'instruction-entry', 'contribution-guide', 'test-files', 'test-command', 'static-checks', 'ci-workflow']) assert.equal(checks[id].status, 'fail', id);
});

test('incomplete relevant evidence stays unknown, including test and workflow content', () => {
  const snap = good(); snap.files = [];
  const checks = inspectCapabilities(snap);
  for (const id of Object.keys(checks)) assert.equal(checks[id].status, 'unknown', id);
  const partial = inspectCapabilities(fixture({}, { coverage: { treeComplete: false } }));
  assert.ok(Object.values(partial).every(c => c.status === 'unknown'));
  const truncated = good(); truncated.files.forEach(f => { f.content = ''; f.truncated = true; });
  assert.ok(Object.values(inspectCapabilities(truncated)).every(c => c.status === 'unknown'));
});

test('package script references resolve within the selected working directory with a recursion bound', () => {
  const checks = inspectCapabilities(fixture({ 'README.md': '## Setup\n```sh\ncd client\npnpm install\n```\nRun `pnpm -C client run verify` before submitting changes.', 'package.json': pkg({ name: 'root', scripts: { test: 'npm --prefix client run verify' } }), 'client/package.json': pkg({ name: 'client', scripts: { verify: 'pnpm run unit', unit: 'node --test' } }), 'client/tests/a.test.mjs': nodeTest }));
  assert.equal(checks['setup-command'].status, 'pass');
  assert.equal(checks['test-command'].status, 'pass');
  const cycle = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { test: 'yarn run unit', unit: 'npm test' } }) }));
  assert.equal(cycle['test-command'].status, 'unknown');
});

test('tool dependencies and actual command purpose matter', () => {
  const missing = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { test: 'vitest run', lint: 'tsc --noEmit' } }) }));
  assert.equal(missing['test-command'].status, 'fail');
  assert.equal(missing['static-checks'].status, 'fail');
  const present = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { test: 'vitest run', lint: 'tsc --noEmit' }, devDependencies: { vitest: '3', typescript: '5' } }), 'tests/a.test.mjs': "import { test, expect } from 'vitest';\ntest('adds', () => { expect(1 + 1).toBe(2); });" }));
  assert.equal(present['test-command'].status, 'pass');
  assert.equal(present['static-checks'].status, 'pass');
  const formatter = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { lint: 'prettier --write .' }, devDependencies: { prettier: '3' } }) }));
  assert.equal(formatter['static-checks'].status, 'fail');
});

test('unfamiliar wrappers and uncertain shell semantics stay unknown', () => {
  for (const command of ['node scripts/check.mjs', 'custom-check --tests', 'node --test || true', 'node --test | tee results.txt']) {
    const checks = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { test: command } }), 'scripts/check.mjs': "import { run } from './custom.mjs';\nrun();" }));
    assert.equal(checks['test-command'].status, 'unknown', command);
  }
  const noop = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { test: 'node scripts/test.mjs' } }), 'scripts/test.mjs': "console.log('all passed');" }));
  assert.equal(noop['test-command'].status, 'fail');
});

test('simple Make and shell wrappers resolve when their inspected bodies establish checks', () => {
  const checks = inspectCapabilities(fixture({ 'README.md': 'Run `make test` before submitting changes.', 'Makefile': 'test:\n\tnode --test\n', 'package.json': pkg({ scripts: { lint: 'sh scripts/lint.sh' } }), 'scripts/lint.sh': '#!/bin/sh\nexec node --check src/main.js\n', 'tests/a.test.mjs': nodeTest }));
  assert.equal(checks['test-command'].status, 'pass');
  assert.equal(checks['static-checks'].status, 'pass');
});

test('native Python, Rust, and Go declarations establish usable conventions', () => {
  const projects = [
    { 'pyproject.toml': '[project]\nname = "app"\nrequires-python = ">=3.11"\ndependencies = []\n', 'tests/test_app.py': 'import unittest\nclass AppTest(unittest.TestCase):\n    def test_add(self):\n        self.assertEqual(1 + 1, 2)\n', 'README.md': '## Setup\nRun `python -m pip install .`.\nRun `python -m unittest discover` before submitting changes.' },
    { 'Cargo.toml': '[package]\nname = "app"\nversion = "0.1.0"\nrust-version = "1.80"\n[dependencies]\n', 'src/lib.rs': '#[cfg(test)] mod tests { #[test] fn works() { assert_eq!(2, 2); } }', 'README.md': '## Setup\nRun `cargo build`.\nRun `cargo test` before submitting changes.' },
    { 'go.mod': 'module example.com/app\n\ngo 1.23\n', 'app_test.go': 'package app\nimport "testing"\nfunc TestAdd(t *testing.T) { if 1+1 != 2 { t.Fatal("wrong sum") } }', 'README.md': '## Setup\nRun `go mod download`.\nRun `go test ./...` before submitting changes.' },
  ];
  for (const contents of projects) for (const id of ['build-manifest', 'runtime-version', 'lockfile', 'setup-command', 'test-files', 'test-command']) {
    const check = inspectCapabilities(fixture(contents))[id];
    assert.equal(check.status, 'pass', `${Object.keys(contents)[0]} ${id}: ${check.reason}`);
  }
});

test('dependency-free manifests need no lockfile, while declarations alone are not runtime versions', () => {
  const free = inspectCapabilities(fixture({ 'package.json': pkg({ name: 'app', version: '1.0.0', dependencies: {}, scripts: { test: 'node --test' } }) }));
  assert.equal(free.lockfile.status, 'pass');
  assert.equal(free['runtime-version'].status, 'fail');
  const requirements = inspectCapabilities(fixture({ 'requirements.txt': 'pytest==8.2.0\nrequests==2.32.0\n', '.python-version': '3.12\n' }));
  assert.equal(requirements.lockfile.status, 'pass');
  assert.equal(requirements['runtime-version'].status, 'pass');
});

test('only proven broken primary setup commands create blocker metadata', () => {
  const missing = inspectCapabilities(fixture({ 'README.md': '## Setup\nRun `npm run bootstrap` to set up the project.', 'package.json': pkg({ name: 'app', scripts: {} }) }));
  assert.equal(missing['setup-command'].blocker?.kind, 'missing-script');
  assert.ok(missing['setup-command'].blocker.evidence.some(e => e.path === 'package.json'));
  const always = inspectCapabilities(fixture({ 'README.md': '## Setup\nRun `npm run setup`.', 'package.json': pkg({ scripts: { setup: 'exit 1' } }) }));
  assert.equal(always['setup-command'].blocker?.kind, 'always-fails');
  const generated = inspectCapabilities(fixture({ 'README.md': '## Setup\nRun `node generated/setup.mjs`.', 'package.json': pkg({ name: 'app' }) }));
  assert.equal(generated['setup-command'].status, 'unknown');
  assert.equal(generated['setup-command'].blocker, undefined);
  const unread = fixture({ 'README.md': '## Setup\nRun `npm run setup`.', 'package.json': '' }); unread.files = unread.files.filter(f => f.path !== 'package.json');
  assert.equal(inspectCapabilities(unread)['setup-command'].blocker, undefined);
});

test('successful deployment and skipped validation do not establish CI health', () => {
  for (const run of [{ path: '.github/workflows/deploy.yml', name: 'Deploy', status: 'completed', conclusion: 'success' }, { path: '.github/workflows/test.yml', name: 'Checks', status: 'completed', conclusion: 'success', jobsAvailable: true, jobs: [{ name: 'checks', status: 'completed', conclusion: 'success', steps: [{ name: 'Run tests', status: 'completed', conclusion: 'skipped' }] }] }]) {
    const snap = good(); snap.ci.runs = [run];
    assert.equal(inspectCapabilities(snap)['ci-health'].status, 'unknown');
  }
});

test('CI health uses associated validation steps and ignores optional unrelated failures', () => {
  const snap = good();
  snap.files.find(f => f.path.endsWith('test.yml')).content += '  experimental:\n    continue-on-error: true\n    runs-on: ubuntu-latest\n    steps:\n      - run: false\n';
  snap.ci.runs = [{ path: '.github/workflows/test.yml', name: 'Checks', status: 'completed', conclusion: 'failure', jobsAvailable: true, jobs: [{ name: 'checks', status: 'completed', conclusion: 'success', steps: [{ name: 'Run tests', status: 'completed', conclusion: 'success' }] }, { name: 'experimental', status: 'completed', conclusion: 'failure', steps: [{ name: 'Run false', status: 'completed', conclusion: 'failure' }] }] }];
  assert.equal(inspectCapabilities(snap)['ci-health'].status, 'pass');
  snap.ci.runs[0].jobs[0].steps[0].conclusion = 'failure';
  assert.equal(inspectCapabilities(snap)['ci-health'].status, 'fail');
});

test('external CI and unsupported tests remain reviewable instead of assumed absent', () => {
  const checks = inspectCapabilities(fixture({ '.gitlab-ci.yml': 'test:\n  script: custom-verify\n', 'tests/AppTest.java': '@Test void works() { assertEquals(2, add(1, 1)); }', 'pom.xml': '<project><modelVersion>4.0.0</modelVersion></project>' }));
  assert.equal(checks['ci-workflow'].status, 'unknown');
  assert.equal(checks['test-files'].status, 'unknown');
  assert.equal(checks['test-command'].status, 'unknown');
});

test('comments, skipped declarations and incidental tool names cannot manufacture validation', () => {
  const checks = inspectCapabilities(fixture({ 'tests/a.test.mjs': "// test('real', () => assert.equal(1, 1));\ntest.skip('later', () => assert.equal(2, 2));", '.github/workflows/test.yml': 'jobs:\n  deploy:\n    runs-on: ubuntu-latest\n    steps:\n      - name: node --test\n        run: echo done\n', 'README.md': '# TODO\n<!-- Run npm test -->' }));
  assert.equal(checks['test-files'].status, 'fail');
  assert.equal(checks['ci-workflow'].status, 'fail');
  assert.equal(checks['instruction-entry'].status, 'fail');
});

test('assertions outside a test and inline comments do not turn an empty test into feedback', () => {
  for (const content of ["test('empty', () => {});\nfunction helper() { assert.equal(1, 1); }", "test('empty', () => { // assert.equal(1, 1)\n});", "test('empty', () => {});\nit.skip('later', () => { assert.equal(1, 1); });"]) {
    assert.equal(inspectCapabilities(fixture({ 'tests/a.test.mjs': content }))['test-files'].status, 'fail', content);
  }
});

test('quoted semicolons in print-only scripts are still recognized as no-ops', () => {
  const checks = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { test: 'node -e "console.log(1);"' } }) }));
  assert.equal(checks['test-command'].status, 'fail');
});

test('npm ci needs usable lock evidence, not just the filename', () => {
  const snap = fixture({ 'README.md': 'Run npm ci to install the project.', 'package.json': pkg({ scripts: { test: 'node --test' } }), 'package-lock.json': '{}' });
  assert.equal(inspectCapabilities(snap)['setup-command'].status, 'fail');
  snap.files = snap.files.filter(f => f.path !== 'package-lock.json');
  assert.equal(inspectCapabilities(snap)['setup-command'].status, 'unknown');
});

test('truncated realistic package-lock.json establishes lockfile and npm ci while empty truncated stays unknown', () => {
  const longLock = '{\n  "name": "app",\n  "lockfileVersion": 3,\n  "packages": {\n    "": { "dependencies": { "a": "1.0.0" } },\n    "node_modules/a": { "version": "1.0.0" }' + ',\n    "node_modules/b": { "version": "1.0.0" }'.repeat(300);
  const snap = fixture({ 'README.md': '## Setup\nRun `npm ci` to install dependencies.', 'package.json': pkg({ name: 'app', dependencies: { a: '1.0.0' }, scripts: { test: 'node --test' } }), 'package-lock.json': longLock.slice(0, 8000) });
  snap.files.find(f => f.path === 'package-lock.json').truncated = true;
  const checks = inspectCapabilities(snap);
  assert.equal(checks.lockfile.status, 'pass');
  assert.equal(checks['setup-command'].status, 'pass');
  const stub = fixture({ 'README.md': '## Setup\nRun `npm ci`.', 'package.json': pkg({ name: 'app', dependencies: { a: '1.0.0' } }), 'package-lock.json': '{"name":"app","lockfileVersion":3,"packages":{}}' });
  stub.files.find(f => f.path === 'package-lock.json').truncated = true;
  assert.equal(inspectCapabilities(stub).lockfile.status, 'unknown');
  assert.equal(inspectCapabilities(stub)['setup-command'].status, 'unknown');
});

test('workflow command context follows step working-directory regardless of field order', () => {
  const snap = fixture({ 'package.json': pkg({ scripts: { test: 'node --test' } }), 'client/package.json': pkg({ scripts: { test: 'echo placeholder' } }), '.github/workflows/test.yml': 'jobs:\n  checks:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm test\n        working-directory: client\n' });
  assert.equal(inspectCapabilities(snap)['ci-workflow'].status, 'fail');
});

test('optional validation failures do not override successful required validation', () => {
  const snap = good();
  snap.files.find(f => f.path.endsWith('test.yml')).content += '      - name: Experimental tests\n        continue-on-error: true\n        run: npm test\n';
  snap.ci.runs = [{ path: '.github/workflows/test.yml', status: 'completed', conclusion: 'success', jobsAvailable: true, jobs: [{ name: 'checks', status: 'completed', conclusion: 'success', steps: [{ name: 'Run tests', status: 'completed', conclusion: 'success' }, { name: 'Experimental tests', status: 'completed', conclusion: 'failure' }] }] }];
  assert.equal(inspectCapabilities(snap)['ci-health'].status, 'pass');
});

test('unresolved workflow defaults and control flow cannot establish validation', () => {
  for (const body of [
    'defaults:\n  run:\n    working-directory: generated\njobs:\n  checks:\n    steps:\n      - run: npm test\n',
    'jobs:\n  checks:\n    steps:\n      - run: |\n          custom-setup\n          npm test\n',
    'jobs:\n  checks:\n    steps:\n      - run: |\n          exit 0\n          npm test\n',
    'jobs:\n  checks:\n    steps:\n      - run: npm test\n        shell: python\n',
  ]) {
    const checks = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { test: 'node --test' } }), '.github/workflows/test.yml': body }));
    assert.notEqual(checks['ci-workflow'].status, 'pass', body);
  }
});

test('shell wrappers need established failure propagation across commands', () => {
  for (const body of ['#!/bin/sh\nnode --test\necho done\n', '#!/bin/sh\nset -u\nnode --test\necho done\n']) {
    const checks = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { test: 'sh scripts/test.sh' } }), 'scripts/test.sh': body, 'tests/a.test.mjs': nodeTest }));
    assert.equal(checks['test-command'].status, 'unknown', body);
  }
  const guarded = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { test: 'sh scripts/test.sh' } }), 'scripts/test.sh': '#!/bin/sh\nset -e\nnode --test\necho done\n', 'tests/a.test.mjs': nodeTest }));
  assert.equal(guarded['test-command'].status, 'pass');
});

test('custom Make shell and error handling require review before validation credit', () => {
  for (const directive of ['.ONESHELL:\n', '.IGNORE:\n', 'SHELL := python\n', '.SHELLFLAGS := -c\n']) {
    const checks = inspectCapabilities(fixture({ 'README.md': 'Run `make test` before submitting changes.', 'Makefile': `${directive}test:\n\tnode --test\n\techo done\n`, 'tests/a.test.mjs': nodeTest }));
    assert.equal(checks['test-command'].status, 'unknown', directive);
  }
});

test('npm validation includes lifecycle hooks instead of inspecting only the named script', () => {
  for (const hook of ['pretest', 'posttest']) {
    const checks = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { [hook]: 'exit 1', test: 'node --test' } }), 'tests/a.test.mjs': nodeTest }));
    assert.notEqual(checks['test-command'].status, 'pass', hook);
  }
  const custom = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { pretest: 'node scripts/prepare.mjs', test: 'node --test' } }), 'scripts/prepare.mjs': 'await generateFixtures();', 'tests/a.test.mjs': nodeTest }));
  assert.equal(custom['test-command'].status, 'unknown');
  const nested = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { test: 'npm run unit', preunit: 'exit 1', unit: 'node --test' } }), 'tests/a.test.mjs': nodeTest }));
  assert.notEqual(nested['test-command'].status, 'pass');
});

test('help, listing, and collection modes do not establish a test command', () => {
  for (const command of ['node --test --help', 'playwright test --list', 'jest --listTests', 'vitest --help', 'npm run unit -- --help']) {
    const checks = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { test: command, unit: 'node --test' }, devDependencies: { '@playwright/test': '1', jest: '30', vitest: '3' } }), 'tests/a.test.mjs': nodeTest }));
    assert.notEqual(checks['test-command'].status, 'pass', command);
  }
});

test('recognized runners need nonempty tests while unfamiliar or unread tests stay unknown', () => {
  const manifest = pkg({ scripts: { test: 'node --test' } });
  for (const tests of [{}, { 'tests/a.test.mjs': "test('empty', () => {});" }]) {
    assert.equal(inspectCapabilities(fixture({ 'package.json': manifest, ...tests }))['test-command'].status, 'fail');
  }
  for (const tests of [{ 'tests/a.test.mjs': 'customFramework.verify();' }, { 'tests/Fixture.java': '@Test void check() { customAssert(); }' }]) {
    assert.equal(inspectCapabilities(fixture({ 'package.json': manifest, ...tests }))['test-command'].status, 'unknown');
  }
  const unread = fixture({ 'package.json': manifest, 'tests/a.test.mjs': nodeTest }); unread.files = unread.files.filter(f => f.path === 'package.json');
  assert.equal(inspectCapabilities(unread)['test-command'].status, 'unknown');
  const partial = fixture({ 'package.json': manifest }, { coverage: { treeComplete: false } });
  assert.equal(inspectCapabilities(partial)['test-command'].status, 'unknown');
});

test('duplicate CI step or job names do not select an arbitrary successful result', () => {
  const snap = good();
  snap.ci.runs = [{ path: '.github/workflows/test.yml', status: 'completed', conclusion: 'failure', jobsAvailable: true, jobs: [{ name: 'checks', status: 'completed', conclusion: 'failure', steps: [{ name: 'Run tests', status: 'completed', conclusion: 'success' }, { name: 'Run tests', status: 'completed', conclusion: 'failure' }] }] }];
  assert.equal(inspectCapabilities(snap)['ci-health'].status, 'unknown');
  snap.ci.runs[0].jobs = [
    { name: 'checks', steps: [{ name: 'Run tests', status: 'completed', conclusion: 'success' }] },
    { name: 'checks', steps: [{ name: 'Run tests', status: 'completed', conclusion: 'failure' }] },
  ];
  assert.equal(inspectCapabilities(snap)['ci-health'].status, 'unknown');
});

test('matrix CI jobs, set -euo pipefail, multiline build+test, and URLs/globs work cleanly', () => {
  const matrixWorkflow = [
    'name: CI',
    'on: push',
    'jobs:',
    '  test:',
    '    strategy:',
    '      matrix:',
    '        os: [ubuntu-latest, windows-latest]',
    '    runs-on: ${{ matrix.os }}',
    '    steps:',
    '      - run: |',
    '          set -euo pipefail',
    '          npm run build',
    '          npm test',
  ].join('\n');
  const snap = fixture({
    'package.json': pkg({ name: 'app', scripts: { build: 'node -e "1"', test: 'node --test' } }),
    'tests/a.test.mjs': nodeTest,
    '.github/workflows/ci.yml': matrixWorkflow,
  }, {
    ci: {
      available: true,
      runs: [{
        path: '.github/workflows/ci.yml', name: 'CI', status: 'completed', conclusion: 'success', jobsAvailable: true,
        jobs: [
          { name: 'test (ubuntu-latest)', status: 'completed', conclusion: 'success', steps: [{ name: 'Run set -euo pipefail', status: 'completed', conclusion: 'success' }] },
          { name: 'test (windows-latest)', status: 'completed', conclusion: 'success', steps: [{ name: 'Run set -euo pipefail', status: 'completed', conclusion: 'success' }] },
        ],
      }],
    },
  });
  const checks = inspectCapabilities(snap);
  assert.equal(checks['ci-workflow'].status, 'pass');
  assert.equal(checks['ci-health'].status, 'pass');
  snap.ci.runs[0].jobs[1].steps[0].conclusion = 'failure';
  assert.equal(inspectCapabilities(snap)['ci-health'].status, 'fail');
  const globWorkflow = 'name: Py\n# https://example.com?a=1&branch=main\njobs:\n  checks:\n    runs-on: ubuntu-latest\n    steps:\n      - run: pytest *_test.py\n';
  const pySnap = fixture({ 'pyproject.toml': '[project]\nname="a"\ndependencies=["pytest"]', 'tests/a_test.py': 'def test_ok():\n    assert 1 == 1\n', '.github/workflows/py.yml': globWorkflow });
  assert.equal(inspectCapabilities(pySnap)['ci-workflow'].status, 'pass');
  const guarded = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { test: 'sh scripts/test.sh' } }), 'scripts/test.sh': '#!/bin/sh\nset -euo pipefail\nnode --test\necho done\n', 'tests/a.test.mjs': nodeTest }));
  assert.equal(guarded['test-command'].status, 'pass');
});

test('regex script names, monorepo flags, hoisted devDependencies, tsc tsconfig, bare yarn, and python -m ruff resolve cleanly', () => {
  const metachar = inspectCapabilities(fixture({ 'package.json': pkg({ scripts: { 'test:foo(bar)[1]': 'node --test' } }), 'tests/a.test.mjs': nodeTest }));
  assert.equal(metachar['test-command'].status, 'pass');
  for (const cmd of ['npm --workspaces run test', 'pnpm -r test', 'pnpm --filter web install']) {
    const res = inspectCapabilities(fixture({ 'README.md': `## Setup\nRun \`${cmd}\` to get started.`, 'package.json': pkg({ name: 'root', scripts: {} }) }));
    assert.equal(res['setup-command'].blocker, undefined, cmd);
    assert.notEqual(res['setup-command'].status, 'fail', cmd);
  }
  const hoisted = inspectCapabilities(fixture({
    'package.json': pkg({ name: 'root', workspaces: ['packages/*'], devDependencies: { vitest: '3', typescript: '5' } }),
    'packages/web/package.json': pkg({ name: 'web', scripts: { test: 'vitest run', typecheck: 'tsc' } }),
    'packages/web/tsconfig.json': JSON.stringify({ compilerOptions: { noEmit: true } }),
    'packages/web/tests/a.test.mjs': "import { test, expect } from 'vitest';\ntest('ok', () => { expect(1).toBe(1); });",
  }));
  assert.equal(hoisted['test-command'].status, 'pass');
  assert.equal(hoisted['static-checks'].status, 'pass');
  const yarnAndRuff = inspectCapabilities(fixture({
    'README.md': '## Setup\n```sh\ncd client\nyarn\n```\n```json\n{"scripts": {"test": "exit 1"}}\n```\nRun `python -m ruff check .` before submitting.',
    'package.json': pkg({ name: 'root' }),
    'client/package.json': pkg({ name: 'client' }),
    'pyproject.toml': '[project]\nname = "app"\ndependencies = ["ruff"]\n',
  }));
  assert.equal(yarnAndRuff['setup-command'].status, 'pass');
  assert.equal(yarnAndRuff['static-checks'].status, 'pass');
});

test('language-aware comment/string stripping, node:test options, arrow tests, Rust lifetimes, and library install snippets work accurately', () => {
  const pyDiv = inspectCapabilities(fixture({ 'tests/test_math.py': 'def test_div():\n    assert 10 // 3 == 3\n' }));
  assert.equal(pyDiv['test-files'].status, 'pass');
  const rustLifetimes = inspectCapabilities(fixture({
    'Cargo.toml': '[package]\nname = "app"\nversion = "0.1.0"\n[target.\'cfg(unix)\'.dependencies]\nlibc = "0.2"\n',
    'src/lib.rs': "pub fn first<'a>(s: &'a str) -> &'a str { s }\n#[cfg(test)]\nmod tests {\n  use super::*;\n  #[test]\n  fn works() {\n    let x: &'static str = \"ok\";\n    assert_eq!(first(x), \"ok\");\n  }\n}\n",
  }));
  assert.equal(rustLifetimes['test-files'].status, 'pass');
  assert.equal(rustLifetimes.lockfile.status, 'fail');
  const zeroTestRust = inspectCapabilities(fixture({ 'Cargo.toml': '[package]\nname = "app"\nversion = "0.1.0"\n', 'src/main.rs': 'fn main() { println!("hi"); }\n' }));
  assert.equal(zeroTestRust['test-files'].status, 'fail');
  const jsEdge = inspectCapabilities(fixture({
    'tests/opts.test.mjs': "test('with options', { timeout: 5000 }, () => { assert.equal(1, 1); });\n",
    'tests/arrow.test.mjs': "test('expr arrow', () => expect(2).toBe(2));\n",
    'tests/glob.test.mjs': "test('glob string', () => { const p = 'src/**/*.ts'; const q = '*/'; assert.equal(p.length > 0, true); });\n",
  }));
  assert.equal(jsEdge['test-files'].status, 'pass');
  const tomlComment = inspectCapabilities(fixture({ 'pyproject.toml': '# [project]\n# requires-python = ">=3.11"\n' }));
  assert.equal(tomlComment['build-manifest'].status, 'fail');
  assert.equal(tomlComment['runtime-version'].status, 'fail');
  const libInstall = inspectCapabilities(fixture({ 'README.md': '## Install\nRun `npm install my-cool-lib` in your project.', 'package.json': pkg({ name: 'my-cool-lib' }) }));
  assert.equal(libInstall['setup-command'].status, 'fail');
});

test('polyglot ecosystems, mise.toml, Poetry, hash-pinned requirements, and modern test idioms are recognized', () => {
  const mise = inspectCapabilities(fixture({ 'mise.toml': '[tools]\nnode = "22"\n', 'package.json': pkg({ name: 'a' }) }));
  assert.equal(mise['runtime-version'].status, 'pass');
  const poetry = inspectCapabilities(fixture({ 'pyproject.toml': '[tool.poetry]\nname = "a"\n[tool.poetry.dependencies]\npython = "^3.11"\n' }));
  assert.equal(poetry['runtime-version'].status, 'pass');
  const hashedReq = inspectCapabilities(fixture({ 'requirements.txt': 'requests==2.32.3 \\\n  --hash=sha256:abcdef0123456789\n' }));
  assert.equal(hashedReq.lockfile.status, 'pass');
  const deno = inspectCapabilities(fixture({ 'deno.json': '{"tasks":{"test":"deno test"}}', 'deno.lock': '{"version":"4"}', 'README.md': 'Run `deno test` and `deno lint`.', 'tests/app_test.ts': 'Deno.test("ok", () => { assert.strict.equal(1, 1); });\n' }));
  assert.equal(deno['build-manifest'].status, 'pass');
  assert.equal(deno.lockfile.status, 'pass');
  assert.equal(deno['test-files'].status, 'pass');
  assert.equal(deno['test-command'].status, 'pass');
  assert.equal(deno['static-checks'].status, 'pass');
  const dotnet = inspectCapabilities(fixture({ 'App.csproj': '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net8.0</TargetFramework></PropertyGroup></Project>', 'README.md': 'Run `dotnet test` to verify.' }));
  assert.equal(dotnet['build-manifest'].status, 'pass');
  assert.equal(dotnet['runtime-version'].status, 'pass');
  const gradle = inspectCapabilities(fixture({ 'build.gradle.kts': 'plugins { kotlin("jvm") }\ndependencies { testImplementation("junit") }\n' }));
  assert.equal(gradle['build-manifest'].status, 'pass');
  const idioms = inspectCapabilities(fixture({
    'tests/a.test.js': 'test.each([1,2])("n", n => { expect(n).toBeGreaterThan(0); });\n',
    'tests/ava.test.js': 'test("ava", t => { t.deepEqual({ a: 1 }, { a: 1 }); });\n',
    'tests/py_test.py': 'def test_err():\n    with pytest.raises(ValueError):\n        int("x")\n',
    'src/lib.rs': '#[test]\n#[should_panic]\nfn explodes() { panic!("boom"); }\n',
  }));
  assert.equal(idioms['test-files'].status, 'pass');
});
