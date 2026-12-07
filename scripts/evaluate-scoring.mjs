// Offline evaluation of the production scorer. No target repository code is executed.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { RUBRIC, RUBRIC_VERSION, summarizeScore, scoreSnapshot } from '../src/score.mjs';
import { RISK_RULES } from '../src/risks.mjs';

assert.equal(RUBRIC_VERSION, '0.4.0', 'Rebaseline this implementation evaluation when the rubric changes.');
assert.equal(RUBRIC.reduce((sum, rule) => sum + rule.weight, 0), 100);
const group = (categories, status) => Object.fromEntries(RUBRIC.filter(rule => categories.includes(rule.category)).map(rule => [rule.id, status]));
const evidence = (path = 'AGENTS.md', line = 1) => ({ path, line, url: `https://github.com/example/synthetic/blob/${'a'.repeat(40)}/${path}#L${line}` });
const source = evidence(), contract = evidence('package.json', 2);
const checks = (states = {}, metadata = {}) => RUBRIC.map(rule => ({ id: rule.id, status: states[rule.id] || 'pass', reviewed: true, evidence: [source], ...metadata[rule.id] }));
const observed = (id, affectedChecks, extra = {}) => ({ id, status: 'observed', reviewed: true, reason: 'Synthetic adjudicated evidence for this policy scenario.', attribution: 'supported', affectedChecks, evidence: [source], corroboration: [contract], ...extra });
const assessedRisks = overrides => RISK_RULES.map(rule => ({ id: rule.id, status: 'not-observed', reviewed: true, reason: 'No hazard stipulated in this synthetic scenario.', ...(overrides || []).find(item => item.id === rule.id) }));
const blocker = { kind: 'missing-script', evidence: [source, contract] };
const stale = observed('stale-guidance', ['instruction-quality']);
const falseValidation = observed('false-validation', ['test-command']);
const setupBlocked = observed('setup-blocked', ['setup-command']);
const untrustworthy = observed('validation-untrustworthy', ['test-command']);
const harmful = observed('harmful-direction', ['instruction-quality']);
const noTests = { 'test-files': 'fail', 'test-command': 'fail', 'test-quality': 'fail' };
const capRisks = [
  observed('stale-guidance', ['setup-command'], { evidence: [evidence('README.md', 4)] }),
  observed('obsolete-example', ['context-quality'], { evidence: [evidence('README.md', 9)] }),
  observed('generated-output', ['change-boundaries'], { evidence: [evidence('CONTRIBUTING.md', 7)] }),
  observed('false-validation', ['static-checks'], { evidence: [evidence('package.json', 14)] }),
];

// Verdicts are stipulated inputs. The imported scorer owns all arithmetic and evidence guards.
const scenarios = [
  { id: 'complete', name: 'All capabilities supported; hazards assessed absent', expected: 100 },
  { id: 'basics', name: 'Setup and validation only', states: group(['instructions', 'context', 'boundaries'], 'fail'), expected: 70 },
  { id: 'prose', name: 'Guidance and context only', states: group(['setup', 'validation'], 'fail'), expected: 30 },
  { id: 'partial', name: 'Partial eight-point instruction criterion offsets a five-point hazard', states: { 'instruction-quality': 'partial' }, risks: [stale], expected: 95, deduction: 1 },
  { id: 'fractional', name: 'Partial five-point static check offsets a ten-point hazard', states: { 'static-checks': 'partial' }, risks: [observed('false-validation', ['static-checks'])], expected: 90, deduction: 7.5 },
  { id: 'overlap', name: 'Overlapping causes merge before offsets', states: { 'instruction-quality': 'partial' }, risks: [stale, observed('verification-bypass', ['instruction-quality'])], expected: 90, deduction: 6, causes: 1 },
  { id: 'shared-evidence', name: 'Different criteria with the same cause evidence merge', risks: [observed('stale-guidance', ['setup-command']), observed('obsolete-example', ['context-quality'])], expected: 95, deduction: 5, causes: 1 },
  { id: 'deduction-cap', name: 'Distinct supported hazards are capped at twenty extra points', risks: capRisks, expected: 80, deduction: 20, causes: 4 },
  { id: 'setup-blocked', name: 'Blocked primary setup with matching deterministic blocker', states: { 'setup-command': 'fail' }, metadata: { 'setup-command': { blocker } }, risks: [setupBlocked], expected: 49, ceiling: 49 },
  { id: 'setup-no-blocker', name: 'Setup allegation without a deterministic blocker', states: { 'setup-command': 'fail' }, risks: [setupBlocked], expected: 90, ceiling: 100 },
  { id: 'setup-other-evidence', name: 'Setup allegation cites a different cause from the blocker', states: { 'setup-command': 'fail' }, metadata: { 'setup-command': { blocker: { ...blocker, evidence: [evidence('other.json', 5)] } } }, risks: [setupBlocked], expected: 90, ceiling: 100 },
  { id: 'false-green', name: 'Failed primary test command plus established concealed validation', states: { 'test-command': 'fail' }, risks: [falseValidation, untrustworthy], expected: 49, ceiling: 49, deduction: 0 },
  { id: 'false-green-no-cause', name: 'Untrustworthy-validation allegation without false-validation evidence', states: { 'test-command': 'fail' }, risks: [untrustworthy], expected: 90, ceiling: 100 },
  { id: 'false-green-unknown', name: 'Unknown test command cannot trigger a validation ceiling', states: { 'test-command': 'unknown' }, risks: [falseValidation, untrustworthy], expected: 90, ceiling: 100, deduction: 0 },
  { id: 'harmful-direction', name: 'Materially wrong guidance with a reviewed failed quality criterion', states: { 'instruction-quality': 'fail' }, risks: [harmful], expected: 74, ceiling: 74, deduction: 2 },
  { id: 'harmful-not-reviewed', name: 'Unreviewed quality failure cannot establish the guidance ceiling', states: { 'instruction-quality': 'fail' }, metadata: { 'instruction-quality': { reviewed: false } }, risks: [harmful], expected: 90, ceiling: 100, deduction: 2 },
  { id: 'no-feedback', name: 'All behavioral feedback criteria fail with reviewed test quality', states: noTests, expected: 70, ceiling: 74 },
  { id: 'no-feedback-not-reviewed', name: 'Unreviewed test quality cannot establish missing-feedback ceiling', states: noTests, metadata: { 'test-quality': { reviewed: false } }, expected: 70, ceiling: 100 },
  { id: 'strictest', name: 'Confirmed setup and guidance blockers use only the strictest ceiling', states: { 'setup-command': 'fail', 'instruction-quality': 'fail' }, metadata: { 'setup-command': { blocker } }, risks: [setupBlocked, harmful], expected: 49, ceiling: 49, deduction: 2 },
  { id: 'unknown-risk', name: 'Unknown hazard receives no deduction or ceiling', risks: [{ ...stale, status: 'unknown' }], expected: 100, deduction: 0, ceiling: 100 },
  { id: 'unclear-attribution', name: 'Observed concern with unclear attribution receives no charge', risks: [{ ...stale, attribution: 'unclear' }], expected: 100, deduction: 0 },
  { id: 'missing-corroboration', name: 'Observed concern without corroboration receives no charge', risks: [{ ...stale, corroboration: [] }], expected: 100, deduction: 0 },
  { id: 'unknown-criterion', name: 'Unknown positive criterion cannot offset or authorize a hazard charge', states: { 'instruction-quality': 'unknown' }, risks: [stale], expected: 92, deduction: 0 },
  { id: 'external-ci', name: 'Unresolved external CI remains provisional without a charge', states: { 'ci-workflow': 'unknown', 'ci-health': 'unknown' }, expected: 95, deduction: 0, ceiling: 100 },
  { id: 'optional', name: 'Justified skips and optional jobs; no verified harmful practice', expected: 100, deduction: 0 },
  { id: 'verbose', name: 'Long relevant documentation; no verified harmful practice', expected: 100, deduction: 0 },
  { id: 'unreviewed', name: 'Structural capabilities supported; quality and risk review pending', states: Object.fromEntries(RUBRIC.filter(rule => rule.review).map(rule => [rule.id, 'unknown'])), unreviewedRisks: true, expected: 52 },
  { id: 'all-unknown', name: 'All positive capabilities and risks unknown', states: Object.fromEntries(RUBRIC.map(rule => [rule.id, 'unknown'])), unreviewedRisks: true, expected: 0, deduction: 0, ceiling: 100 },
  { id: 'floor', name: 'All positive capabilities fail; score never falls below zero', states: Object.fromEntries(RUBRIC.map(rule => [rule.id, 'fail'])), risks: capRisks, expected: 0 },
];
const results = scenarios.map(scenario => {
  const score = summarizeScore(checks(scenario.states, scenario.metadata), scenario.unreviewedRisks ? [] : assessedRisks(scenario.risks));
  assert.equal(score.value, scenario.expected, `${scenario.id}: score`);
  if (scenario.deduction !== undefined) assert.equal(score.deductionTotal, scenario.deduction, `${scenario.id}: deduction`);
  if (scenario.ceiling !== undefined) assert.equal(score.ceiling, scenario.ceiling, `${scenario.id}: ceiling`);
  if (scenario.causes !== undefined) assert.equal(score.deductions.length, scenario.causes, `${scenario.id}: merged causes`);
  assert.ok(score.value >= 0 && score.value <= 100 && score.deductionTotal <= 20);
  return { ...scenario, score };
});
assert.equal(results.find(result => result.id === 'partial').score.deductions[0].offset, 4);
assert.equal(results.find(result => result.id === 'fractional').score.deductions[0].offset, 2.5);
assert.equal(results.find(result => result.id === 'strictest').score.limits.length, 2);
assert.equal(results.find(result => result.id === 'unknown-risk').score.provisional, true);
assert.equal(results.find(result => result.id === 'all-unknown').score.unknownPoints, 100);
assert.ok(results.find(result => result.id === 'deduction-cap').score.deductions.some(item => item.capped));
const sensitivities = RUBRIC.map(rule => {
  const failed = summarizeScore(checks({ [rule.id]: 'fail' }), assessedRisks());
  const partial = summarizeScore(checks({ [rule.id]: 'partial' }), assessedRisks());
  assert.equal(100 - failed.baseEarned, rule.weight, rule.id);
  assert.equal(100 - partial.baseEarned, rule.weight / 2, rule.id);
  return [rule.label, rule.weight, rule.weight / 2];
});

const snapshot = (contents, ci = { available: true, runs: [] }) => ({ repository: { url: 'https://github.com/example/synthetic', sha: 'a'.repeat(40) }, entries: Object.keys(contents).map(path => ({ path, type: 'blob' })), files: Object.entries(contents).map(([path, content]) => ({ path, content, truncated: false })), coverage: { treeComplete: true, skipped: [] }, ci });
// Preserve the historical fixture exactly; report what the current scanner actually establishes.
const cosmetic = scoreSnapshot(snapshot({
  'AGENTS.md': 'TODO', 'README.md': '# Example\nRun npm ci.', 'CONTRIBUTING.md': 'TODO',
  'package.json': JSON.stringify({ engines: { node: '>=24' }, scripts: { test: 'node -e "console.log(1)"', lint: 'node -e "console.log(1)"' } }),
  'package-lock.json': '{}', 'tests/example.test.js': '// no assertions', '.github/workflows/check.yml': 'jobs: {}',
}, { available: true, runs: [{ name: 'Unrelated fixture workflow', status: 'completed', conclusion: 'success', url: 'https://github.com/example/synthetic/actions/runs/1' }] }));
for (const id of ['instruction-entry', 'contribution-guide', 'test-files', 'test-command', 'static-checks', 'ci-workflow']) assert.equal(cosmetic.checks.find(check => check.id === id).status, 'fail', `cosmetic fixture: ${id}`);
assert.equal(cosmetic.checks.find(check => check.id === 'ci-health').status, 'unknown');
assert.equal(cosmetic.deductionTotal, 0);
assert.equal(cosmetic.ceiling, 100);
const supported = scoreSnapshot(snapshot({
  'README.md': '# Calculator\nComputes invoice totals with integer cents.\n\n## Setup\nRun `npm install` to install the project.\n\n## Development\nRun `npm test` before submitting changes. Keep amounts in integer cents.',
  'package.json': JSON.stringify({ name: 'calculator', engines: { node: '>=22' }, dependencies: {}, scripts: { test: 'node --test', lint: 'node --check src/add.mjs' } }),
  'src/add.mjs': 'export const add = (a, b) => a + b;',
  'tests/add.test.mjs': "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { add } from '../src/add.mjs';\ntest('adds integer cents', () => { assert.equal(add(100, 25), 125); });",
  '.github/workflows/test.yml': 'name: Checks\non: push\njobs:\n  checks:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Run tests\n        run: npm test\n',
}, { available: true, runs: [{ path: '.github/workflows/test.yml', name: 'Checks', status: 'completed', conclusion: 'success', jobsAvailable: true, jobs: [{ name: 'checks', status: 'completed', conclusion: 'success', steps: [{ name: 'Run tests', status: 'completed', conclusion: 'success' }] }] }] }));
assert.equal(supported.value, 52);
assert.equal(supported.unknownPoints, 48);
for (const id of ['instruction-entry', 'lockfile', 'ci-health']) assert.equal(supported.checks.find(check => check.id === id).status, 'pass');

const table = (headers, rows) => [headers, headers.map(() => '---'), ...rows].map(row => `| ${row.join(' | ')} |`).join('\n');
const output = `# Scoring implementation evaluation\n\nGenerated by \`node scripts/evaluate-scoring.mjs --write\` using the production rubric **${RUBRIC_VERSION}**, capability scanner, and risk arithmetic.\n\nThis report checks implemented policy using synthetic inputs. It does not measure live repository success, agent task quality, execution reliability, or calibrated probabilities. No target repository commands or paid Copilot trials were run. The [0.3.2 proposal evaluation](scoring-evaluation.md) remains historical evidence; this command writes only this implementation report.\n\n## What is exercised\n\nThe ${scenarios.length} policy scenarios call \`summarizeScore\`, which invokes the production \`scoreRisks\` implementation. Their positive-check statuses, reviewed flags, risk verdicts, attribution, and citations are stipulated. They test score arithmetic and evidence guards after adjudication; they do not test whether a model correctly identifies a hazard. Two file snapshots separately call the production \`scoreSnapshot\` capability scanner.\n\nWeights total 100: setup and validation supply **70 points**, while instructions, context, and change guidance supply **30 points**.\n\n## Weight sensitivity\n\nEach row is verified by changing one criterion in an otherwise supported synthetic score. Fractional points are preserved until final score rounding.\n\n${table(['Criterion', 'Loss for fail', 'Loss for partial'], sensitivities)}\n\n## Policy scenarios\n\nBase points are positive-check credit. Extra deductions subtract supported hazards after offsets for points already lost to the same merged cause. The ceiling applies after deductions. Unknown points and unresolved risk questions remain provisional; they do not authorize a hazard deduction. A ceiling can be established without reducing a score already below it.\n\n${table(['Scenario', 'Base', 'Extra deduction', 'Ceiling', 'Ceiling reduction', 'Final', 'Unknown points / risks'], results.map(({ name, score }) => [name, score.baseEarned, score.deductionTotal, score.ceiling, score.ceilingReduction, score.value, `${score.unknownPoints} / ${score.riskUnknownCount}`]))}\n\nThe partial instruction case loses four of eight positive points, then deducts one additional point for a five-point hazard. The partial static-check case loses 2.5 positive points, then deducts 7.5 for a ten-point hazard. Overlapping evidence or affected criteria merges causes before offsets. Distinct extra deductions stop at twenty points.\n\nThe 49-point setup ceiling requires a failed setup criterion, a deterministic missing-script or unconditional-failure blocker, and matching risk evidence. The 49-point validation ceiling requires a failed test command plus an attributed observed false-validation cause. The 74-point guidance ceiling requires reviewed failed instruction quality; the missing-feedback ceiling requires all three behavioral criteria to fail and test quality to be reviewed. The strictest applicable ceiling is applied once.\n\n## Actual scanner results\n\nThe cosmetic fixture is unchanged from the historical evaluation: TODO guidance, a short README command, Node print-only test/lint scripts, an empty lock object, a comment-only test file, empty workflow jobs, and a successful unrelated workflow. The current scanner returns **${cosmetic.value}/100**, with **${cosmetic.unknownPoints} unknown positive points**, **${cosmetic.riskUnknownCount} unresolved risk questions**, **${cosmetic.deductionTotal} extra deductions**, and ceiling **${cosmetic.ceiling}**. The statuses below are measured outputs, not assumed policy grades.\n\n${table(['Criterion', 'Cosmetic fixture status', 'Earned points'], cosmetic.checks.filter(check => !RUBRIC.find(rule => rule.id === check.id).review).map(check => [check.label, check.status, check.earned]))}\n\nThe supported fixture uses substantive README guidance without an agent-specific file, an explicitly dependency-free Node manifest, real test assertions, a Node syntax-check command, and matching successful validation-step metadata. It receives **${supported.value}/100**, with **${supported.unknownPoints} unknown positive points** and **${supported.riskUnknownCount} unresolved risk questions**. This is full structural credit with content quality and hazard review still pending. The successful CI records are synthetic inputs, not an actual execution performed by this evaluation.\n\nThe cosmetic fixture cannot earn test, static-check, workflow, or CI-health credit from names or unrelated green metadata. Neither fixture receives an inferred hazard deduction or readiness ceiling while risk review is unknown.\n\n## Limits\n\nThese cases verify explicit product rules and selected scanner regressions. They do not establish that the weights, severities, or ceilings predict successful agent changes. Unsupported tools and incomplete evidence can remain unknown for review. A separate effectiveness study would need real tasks, independent outcomes, actual validation runs, and controlled comparisons. See the [proposal](scoring-proposal.md) and [source evidence](scoring-evidence.md) for the policy rationale.\n`;
const docUrl = new URL('../docs/scoring-implementation-evaluation.md', import.meta.url);
if (process.argv.includes('--write')) await writeFile(docUrl, output);
if (process.argv.includes('--check')) {
  const committed = (await readFile(docUrl, 'utf8')).replace(/\r\n/g, '\n');
  assert.equal(committed, output.replace(/\r\n/g, '\n'), 'docs/scoring-implementation-evaluation.md is out of date. Run: node scripts/evaluate-scoring.mjs --write');
}
console.log(`Implementation evaluation passed: ${scenarios.length} policy scenarios, ${sensitivities.length} weight sensitivities, and 2 actual scanner fixtures. Rubric ${RUBRIC_VERSION}; cosmetic ${cosmetic.value}/100 (${cosmetic.unknownPoints} unknown), supported ${supported.value}/100 (${supported.unknownPoints} unknown).`);
