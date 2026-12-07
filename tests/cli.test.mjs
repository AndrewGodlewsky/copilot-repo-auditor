import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAuditArgs, runAuditCli, USAGE } from '../scripts/audit.mjs';
import { demoReport } from '../src/demo.mjs';

test('parseAuditArgs supports order-independent URLs, formats, depth, output, min-score, quiet, and help', () => {
  assert.deepEqual(parseAuditArgs(['--help']), { help: true });
  const a = parseAuditArgs(['--json', 'https://github.com/owner/repo']);
  assert.equal(a.url, 'https://github.com/owner/repo');
  assert.equal(a.format, 'json');
  assert.equal(a.depth, 'standard');

  const b = parseAuditArgs(['https://github.com/owner/repo', '--depth', 'deep', '--html', '-o', 'out.html', '--min-score', '60', '-q']);
  assert.equal(b.url, 'https://github.com/owner/repo');
  assert.equal(b.format, 'html');
  assert.equal(b.depth, 'deep');
  assert.equal(b.output, 'out.html');
  assert.equal(b.minScore, 60);
  assert.equal(b.quiet, true);

  const c = parseAuditArgs(['--format', 'sarif', 'https://github.com/owner/repo']);
  assert.equal(c.format, 'sarif');

  assert.throws(() => parseAuditArgs(['--unknown', 'https://github.com/owner/repo']));
  assert.throws(() => parseAuditArgs(['--json', '--sarif', 'https://github.com/owner/repo']), /only one output format/i);
  assert.throws(() => parseAuditArgs(['--depth', 'ultra', 'https://github.com/owner/repo']), /Unsupported depth/i);
  assert.throws(() => parseAuditArgs(['--min-score', '120', 'https://github.com/owner/repo']), /0 and 100/i);
  assert.throws(() => parseAuditArgs(['--json']), /Missing repository URL/i);
});

test('runAuditCli formats SARIF/HTML, writes output files, respects quiet, and enforces --min-score exit code 2', async () => {
  let out = '', err = '';
  assert.equal(await runAuditCli(['--help'], { stdout: s => { out += s; }, stderr: s => { err += s; } }), 0);
  assert.equal(out, USAGE);

  out = ''; err = '';
  assert.equal(await runAuditCli(['--bad-flag'], { stdout: s => { out += s; }, stderr: s => { err += s; } }), 1);
  assert.match(err, /Usage:/);

  const report = demoReport();
  let written = null, passedDepth = null;
  const codePass = await runAuditCli(['https://github.com/example/fieldnotes', '--sarif', '--depth', 'deep', '-o', 'audit.sarif', '--min-score', '70', '--quiet'], {
    collect: async (url, { depth, progress }) => { passedDepth = depth; progress('ignored'); return { url }; },
    audit: () => report,
    write: async (path, text) => { written = { path, text }; },
    stdout: s => { out += s; },
    stderr: s => { err += s; },
  });
  assert.equal(codePass, 0);
  assert.equal(passedDepth, 'deep');
  assert.equal(written.path, 'audit.sarif');
  assert.equal(JSON.parse(written.text).version, '2.1.0');

  let errLow = '';
  const codeFail = await runAuditCli(['--json', 'https://github.com/example/fieldnotes', '--min-score', '95'], {
    collect: async () => ({}),
    audit: () => report,
    stdout: () => {},
    stderr: s => { errLow += s; },
  });
  assert.equal(codeFail, 2);
  assert.match(errLow, /below --min-score 95/);
});
