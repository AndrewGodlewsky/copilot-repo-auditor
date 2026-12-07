import { parseArgs } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { collectRepository } from '../src/github.mjs';
import { isLocalRepositoryTarget, collectLocalRepository } from '../src/local-collector.mjs';
import { auditSnapshot } from '../src/audit.mjs';
import { markdownReport, sarifReport } from '../src/export.mjs';
import { htmlReport } from '../src/html-report.mjs';

export const USAGE = [
  'Usage: node scripts/audit.mjs [options] <repository-url>',
  '',
  'Options:',
  '  -f, --format <md|json|html|sarif>  Output format (default: md)',
  '      --json                         Shorthand for --format json',
  '      --html                         Shorthand for --format html',
  '      --sarif                        Shorthand for --format sarif',
  '      --depth <standard|deep>        Inspection depth (default: standard)',
  '  -o, --output <path>                Write report to a file instead of stdout',
  '      --min-score <0-100>            Exit with code 2 if score is below threshold',
  '  -q, --quiet                        Suppress progress messages on stderr',
  '  -h, --help                         Show this help message',
].join('\n');

const FORMATS = new Set(['md', 'json', 'html', 'sarif']);
const DEPTHS = new Set(['standard', 'deep']);

export function parseAuditArgs(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: {
      format: { type: 'string', short: 'f' },
      json: { type: 'boolean', default: false },
      html: { type: 'boolean', default: false },
      sarif: { type: 'boolean', default: false },
      depth: { type: 'string', default: 'standard' },
      output: { type: 'string', short: 'o' },
      'min-score': { type: 'string' },
      quiet: { type: 'boolean', short: 'q', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) return { help: true };
  const chosen = [];
  if (values.format !== undefined) chosen.push(values.format.toLowerCase());
  if (values.json) chosen.push('json');
  if (values.html) chosen.push('html');
  if (values.sarif) chosen.push('sarif');
  const uniqueFormats = [...new Set(chosen)];
  if (uniqueFormats.length > 1) throw new Error('Specify only one output format (--format, --json, --html, or --sarif).');
  const format = uniqueFormats[0] || 'md';
  if (!FORMATS.has(format)) throw new Error(`Unsupported format "${format}". Choose md, json, html, or sarif.`);
  const depth = String(values.depth || 'standard').toLowerCase();
  if (!DEPTHS.has(depth)) throw new Error(`Unsupported depth "${depth}". Choose standard or deep.`);
  let minScore = null;
  if (values['min-score'] !== undefined) {
    const parsed = Number(values['min-score']);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) throw new Error('--min-score must be a number between 0 and 100.');
    minScore = parsed;
  }
  if (positionals.length !== 1) throw new Error(positionals.length === 0 ? 'Missing repository URL.' : 'Expected a single repository URL.');
  return { help: false, url: positionals[0], format, depth, output: values.output || null, minScore, quiet: values.quiet };
}

export function formatReport(report, format) {
  if (format === 'json') return JSON.stringify(report, null, 2);
  if (format === 'html') return htmlReport(report);
  if (format === 'sarif') return JSON.stringify(sarifReport(report), null, 2);
  return markdownReport(report);
}

export async function runAuditCli(argv, { collect = collectRepository, audit = auditSnapshot, write = (path, text) => writeFile(path, text, 'utf8'), stdout = text => console.log(text), stderr = text => console.error(text) } = {}) {
  let options;
  try {
    options = parseAuditArgs(argv);
  } catch (error) {
    stderr(`${error.message}\n\n${USAGE}`);
    return 1;
  }
  if (options.help) { stdout(USAGE); return 0; }
  try {
    const collector = collect === collectRepository && isLocalRepositoryTarget(options.url) ? collectLocalRepository : collect;
    const snapshot = await collector(options.url, { depth: options.depth, progress: options.quiet ? () => {} : message => stderr(message) });
    const report = audit(snapshot);
    const rendered = formatReport(report, options.format);
    if (options.output) await write(options.output, rendered);
    else stdout(rendered);
    if (options.minScore !== null && (report.score?.value ?? 0) < options.minScore) {
      if (!options.quiet) stderr(`Readiness score ${report.score?.value ?? 0}/100 is below --min-score ${options.minScore}.`);
      return 2;
    }
    return 0;
  } catch (error) {
    stderr(error.message);
    return 1;
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  process.exitCode = await runAuditCli(process.argv.slice(2));
}
