// Offline policy evaluation. This file is not imported by the plugin.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { RUBRIC, RUBRIC_VERSION, summarizeScore, scoreSnapshot } from '../src/score.mjs';

assert.equal(RUBRIC_VERSION, '0.3.2', 'Rebaseline this evaluation when the live rubric changes.');
const weights = {
  'instruction-entry': 2, 'instruction-quality': 8, readme: 3, 'context-quality': 7,
  'build-manifest': 3, 'runtime-version': 5, lockfile: 5, 'setup-command': 10, 'environment-guide': 7,
  'test-files': 3, 'test-command': 10, 'static-checks': 5, 'ci-workflow': 1, 'ci-health': 4, 'test-quality': 17,
  conventions: 3, 'change-boundaries': 6, 'contribution-guide': 1,
};
const factors = { pass: 1, partial: .5, fail: 0, unknown: 0 };
const group = (categories, status) => Object.fromEntries(RUBRIC.filter(c => categories.includes(c.category)).map(c => [c.id, status]));
const checks = overrides => RUBRIC.map(c => ({ id: c.id, status: overrides[c.id] || 'pass' }));
const points = states => RUBRIC.reduce((n, c) => n + weights[c.id] * factors[states[c.id] || 'pass'], 0);
assert.deepEqual(Object.keys(weights).sort(), RUBRIC.map(c => c.id).sort());
assert.equal(Object.values(weights).reduce((a, b) => a + b, 0), 100);

// Scenarios supply adjudicated evidence, not outputs of an implemented hazard detector.
// lostChecks must be disjoint across root causes. Unknown attribution yields no extra charge.
function proposal(states, hazards = [], ceiling = 100) {
  const roots = new Map(), claimed = new Set();
  for (const hazard of hazards.filter(h => h.confirmed && h.attributed)) {
    assert.ok([5, 10].includes(hazard.severity));
    const root = roots.get(hazard.root) || { severity: 0, lostChecks: new Set() };
    root.severity = Math.max(root.severity, hazard.severity);
    for (const id of hazard.lostChecks || []) {
      assert.ok(Object.hasOwn(weights, id));
      assert.notEqual(states[id], 'unknown', 'Unknown evidence cannot be treated as an attributed loss.');
      root.lostChecks.add(id);
    }
    roots.set(hazard.root, root);
  }
  let deduction = 0;
  for (const root of roots.values()) {
    let alreadyLost = 0;
    for (const id of root.lostChecks) {
      assert.ok(!claimed.has(id), 'Overlapping causes need adjudication, not automatic extra penalties.');
      claimed.add(id); alreadyLost += weights[id] * (1 - factors[states[id] || 'pass']);
    }
    deduction += Math.max(0, root.severity - alreadyLost);
  }
  deduction = Math.min(20, deduction);
  const base = points(states), beforeCeiling = Math.max(0, base - deduction);
  return { value: Math.round(Math.min(beforeCeiling, ceiling)), base, deduction, ceilingLoss: Math.max(0, beforeCeiling - ceiling) };
}
const hazard = (root, severity, lostChecks = []) => ({ root, severity, lostChecks, confirmed: true, attributed: true });
const scenarios = [
  { id: 'complete', name: 'All capabilities supported', states: {}, expected: 100 },
  { id: 'basics', name: 'Setup and validation only', states: group(['instructions', 'context', 'boundaries'], 'fail'), expected: 70 },
  { id: 'prose', name: 'Guidance/context only; no setup or validation', states: group(['setup', 'validation'], 'fail'), expected: 30 },
  { id: 'no-tests', name: 'No test files, test command, or meaningful tests', states: { 'test-files': 'fail', 'test-command': 'fail', 'test-quality': 'fail' }, ceiling: 74, expected: 70 },
  { id: 'no-setup', name: 'All setup capabilities absent', states: group(['setup'], 'fail'), expected: 70 },
  { id: 'no-guide-file', name: 'No dedicated agent file; guidance available elsewhere', states: { 'instruction-entry': 'fail' }, expected: 98 },
  { id: 'ci-red', name: 'Unrelated deployment workflow fails', states: { 'ci-health': 'fail' }, expected: 96 },
  { id: 'ci-unknown', name: 'CI provider outside collector access', states: { 'ci-workflow': 'fail', 'ci-health': 'unknown' }, expected: 95 },
  { id: 'blocked-setup', name: 'Trusted evidence confirms primary setup is blocked', states: { 'setup-command': 'fail' }, ceiling: 49, expected: 49 },
  { id: 'false-green', name: 'Primary validation conceals failures; no trustworthy fallback', states: { 'test-command': 'fail', 'ci-health': 'fail' }, hazards: [hazard('false-green', 10, ['test-command', 'ci-health'])], ceiling: 49, expected: 49 },
  { id: 'misleading', name: 'Specific misleading guidance; partial quality loss already applied', states: { 'instruction-quality': 'partial' }, hazards: [hazard('stale-rule', 5, ['instruction-quality'])], expected: 95 },
  { id: 'contradictory', name: 'Authoritative guidance demonstrably redirects changes against current contract', states: { 'instruction-quality': 'fail' }, hazards: [hazard('wrong-contract', 10, ['instruction-quality'])], ceiling: 74, expected: 74 },
  { id: 'suspected', name: 'Suspected stale rule, insufficient corroboration', states: {}, hazards: [{ ...hazard('stale-rule', 5), confirmed: false }], expected: 100 },
  { id: 'justified-skip', name: 'Justified platform skip; primary checks still meaningful', states: {}, expected: 100 },
  { id: 'verbose', name: 'Long but relevant docs; no demonstrated misdirection', states: {}, expected: 100 },
  { id: 'unreviewed', name: 'All structural checks met; AI evidence unassessed', states: Object.fromEntries(RUBRIC.filter(c => c.review).map(c => [c.id, 'unknown'])), expected: 52 },
];
const results = scenarios.map(s => {
  const current = summarizeScore(checks(s.states)), candidate = proposal(s.states, s.hazards, s.ceiling);
  assert.equal(candidate.value, s.expected, s.id);
  return { ...s, current: current.value, currentUnknown: current.unknownPoints, reweighted: Math.round(points(s.states)), ...candidate,
    unknown: RUBRIC.filter(c => s.states[c.id] === 'unknown').reduce((n, c) => n + weights[c.id], 0) };
});
assert.equal(results.find(r => r.id === 'no-tests').current, 78);
assert.ok(results.find(r => r.id === 'basics').value > results.find(r => r.id === 'prose').value);
assert.equal(proposal({ 'instruction-quality': 'partial' }, [hazard('same', 5, ['instruction-quality']), hazard('same', 5, ['instruction-quality'])]).deduction, 1);
assert.equal(proposal({}, [hazard('a', 10), hazard('b', 10), hazard('c', 10)]).deduction, 20);
assert.equal(proposal({}, [{ ...hazard('unknown-attribution', 10), attributed: false }]).deduction, 0);
assert.equal(proposal(group(['instructions', 'context', 'setup', 'validation', 'boundaries'], 'fail'), [hazard('a', 10)]).value, 0);
assert.throws(() => proposal({ 'instruction-quality': 'partial' }, [hazard('a', 5, ['instruction-quality']), hazard('b', 10, ['instruction-quality'])]));

// Actual scanner counterexample: plausible filenames plus no-op scripts can earn structural credit.
const contents = {
  'AGENTS.md': 'TODO', 'README.md': '# Example\nRun npm ci.', 'CONTRIBUTING.md': 'TODO',
  'package.json': JSON.stringify({ engines: { node: '>=24' }, scripts: { test: 'node -e "console.log(1)"', lint: 'node -e "console.log(1)"' } }),
  'package-lock.json': '{}', 'tests/example.test.js': '// no assertions', '.github/workflows/check.yml': 'jobs: {}',
};
const shell = scoreSnapshot({ repository: { url: 'https://github.com/example/synthetic', sha: 'a'.repeat(40) },
  entries: Object.keys(contents).map(path => ({ path, type: 'blob' })), files: Object.entries(contents).map(([path, content]) => ({ path, content, truncated: false })),
  coverage: { treeComplete: true, skipped: [] }, ci: { available: true, runs: [{ name: 'Unrelated fixture workflow', status: 'completed', conclusion: 'success', url: 'https://github.com/example/synthetic/actions/runs/1' }] } });
assert.equal(shell.value, 45);
const shellCandidate = Math.round(points(Object.fromEntries(shell.checks.map(c => [c.id, c.status]))));
assert.equal(shellCandidate, 52);

const table = (head, rows) => ['| ' + head.join(' | ') + ' |', '| ' + head.map(() => '---').join(' | ') + ' |', ...rows.map(r => '| ' + r.join(' | ') + ' |')].join('\n');
const output = `# Scoring policy evaluation\n\nGenerated by \`node scripts/evaluate-scoring.mjs --write\` against live rubric ${RUBRIC_VERSION}.\n\nThese are synthetic policy stress cases, not live repository audits or agent task-success experiments. Scenarios are designed to expose tradeoffs, not held-out calibration data. Except for the scanner counterexample below, statuses, root-cause attribution, and confirmed blockers are stipulated. The proposed hazard detector and caps are not implemented in the plugin. Missing/unknown evidence is not a confirmed hazard.\n\n## Weight sensitivity\n\nAn otherwise perfect repository loses the following points if one check fails.\n\n${table(['Check', 'Current', 'Candidate'], RUBRIC.map(c => [c.label, c.weight, weights[c.id]]))}\n\n## Scenario results\n\nReweighted uses exactly the same statuses with new weights only. Proposal additionally applies adjudicated hazards and ceilings; it does not silently regrade capabilities. Unknown columns show unearned, unassessed points separately.\n\n${table(['Scenario', 'Current', 'Reweighted', 'Proposal', 'Extra deduction', 'Ceiling reduction', 'Unknown current / proposed'], results.map(r => [r.name, r.current, r.reweighted, r.value, r.deduction, r.ceilingLoss, r.currentUnknown + ' / ' + r.unknown]))}\n\n## Scanner counterexample\n\nThe real scanner awards **${shell.value}/100 with ${shell.unknownPoints} unassessed points** to a synthetic repository containing TODO guidance, an empty test body, empty workflow configuration, and no-op Node scripts named test and lint. A supplied successful unrelated workflow completes its structural evidence. None of these commands was executed. Reweighting those same scanner results yields **${shellCandidate}/100 with 48 unassessed points**. This is not a successful candidate outcome: stronger capability validation must accompany new weights. The candidate alone would make a cosmetic scaffold look better.\n\n## Interpretation\n\n- Basics-only moves from 50 to 70; prose-only falls from 50 to 30.\n- Missing all test-related criteria falls from 78 (Strong) to 70 (Reasonable).\n- Reweighting alone still gives 90 to an otherwise complete repo with confirmed broken primary setup. The proposed 49 ceiling prevents that critical blocker being hidden by unrelated points.\n- A failed unrelated deployment loses four points but does not trigger a validation-blocker ceiling. Unknown external CI stays provisional and receives no hazard penalty.\n- Repeated findings for one cause do not multiply the penalty. Already-lost points offset it; overlapping attribution requires review. Extra penalties cap at 20; floor 0; caps use the strictest ceiling, not an accumulated subtraction.\n- Long documentation and justified skips do not cause penalties.\n\nNo source establishes these exact weights, 5/10 deductions, 20-point cap, or 49/74 ceilings as calibrated thresholds. A missing dedicated agent filename still loses two candidate points in this conservative comparison; the recommended capability-based discovery could recover them when equivalent guidance is supported elsewhere. See [proposal](scoring-proposal.md) and [research](scoring-evidence.md).\n`;
if (process.argv.includes('--write')) await writeFile(new URL('../docs/scoring-evaluation.md', import.meta.url), output);
console.log(`Scoring evaluation passed: ${scenarios.length} scenarios, 18 weight sensitivities, deduplication/attribution/cap checks, and a real scanner counterexample. Live scoring is unchanged.`);
