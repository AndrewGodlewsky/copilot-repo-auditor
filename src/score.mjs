import { inspectCapabilities } from './capabilities.mjs';
import { scoreRisks } from './risks.mjs';

// Weights describe product priorities, not empirically calibrated success probabilities.
export const RUBRIC_VERSION = '0.4.0';
export const RUBRIC = [
  { id: 'instruction-entry', category: 'instructions', label: 'Discoverable operational guidance', weight: 2 },
  { id: 'instruction-quality', category: 'instructions', label: 'Accurate, scoped, actionable instructions', weight: 8, review: true, criterion: 'Instructions give an AI developer accurate commands, paths, and non-obvious constraints, agree with sampled configuration, and scope rules appropriately. They reduce avoidable discovery and conflicting or redundant context. Judge usefulness to the intended agents, not adoption of a particular provider format or measured token savings.' },
  { id: 'readme', category: 'context', label: 'Project overview available', weight: 3 },
  { id: 'context-quality', category: 'context', label: 'Useful architecture and domain context', weight: 7, review: true, criterion: 'Sampled documentation explains intended product behavior, domain meaning, important architecture decisions and invariants, and representative entry points. An AI developer should be able to align a change with project intent and know what a correct result looks like without rediscovering undocumented assumptions.' },
  { id: 'build-manifest', category: 'setup', label: 'Usable build or dependency manifest', weight: 3 },
  { id: 'runtime-version', category: 'setup', label: 'Runtime version declared', weight: 5 },
  { id: 'lockfile', category: 'setup', label: 'Dependency reproducibility established', weight: 5 },
  { id: 'setup-command', category: 'setup', label: 'Supported setup command', weight: 10 },
  { id: 'environment-guide', category: 'setup', label: 'Environment and service requirements explained', weight: 7, review: true, criterion: 'Required configuration, local services, fixtures, or initialization are explained, or evidence establishes that no extra setup is needed. Never require services the project does not use.' },
  { id: 'test-files', category: 'validation', label: 'Automated test cases present', weight: 3 },
  { id: 'test-command', category: 'validation', label: 'Supported test command', weight: 10 },
  { id: 'static-checks', category: 'validation', label: 'Lint or type-check command available', weight: 5, fallbackCriterion: 'File inspection could not resolve this check. Determine whether supplied project instructions, configuration, or source establish a runnable lint or type-check command, including custom wrapper commands. Cite the exact command and evidence of what it checks. A formatter that only rewrites files, a tool dependency alone, a generic check name, or an unrelated research example is insufficient. Do not claim execution. Missing or truncated evidence must remain unknown, not fail. A supported command earns pass; a demonstrably broken or placeholder command earns fail.' },
  { id: 'ci-workflow', category: 'validation', label: 'Automated validation configured', weight: 1 },
  { id: 'ci-health', category: 'validation', label: 'Relevant validation passes at this commit', weight: 4 },
  { id: 'test-quality', category: 'validation', label: 'Meaningful behavioral tests', weight: 17, review: true, criterion: 'Sampled tests give an AI developer trustworthy feedback on intended behavior, domain invariants, and important failure or boundary cases. Consider relevance to sampled source, brittle or redundant assertions, and the ability to validate a focused change. Do not infer full coverage, execution, runtime cost, or production fitness from counts or unrelated CI success.' },
  { id: 'conventions', category: 'boundaries', label: 'Clear coding and test conventions', weight: 3, review: true, criterion: 'Applicable coding/testing conventions or representative patterns are discoverable and consistent. Prefer existing enforced checks over duplicated prose.' },
  { id: 'change-boundaries', category: 'boundaries', label: 'Important change constraints explained', weight: 6, review: true, criterion: 'Relevant production expectations and change constraints, such as public compatibility, data integrity, security boundaries, migrations, generated code, and module responsibilities, are discoverable and supported by checks where possible. Assess only applicable risks; do not invent requirements for workflows the project does not have.' },
  { id: 'contribution-guide', category: 'boundaries', label: 'Contribution workflow documented', weight: 1 },
];
export const SCORE_BANDS = [
  { id: 'poor', min: 0, max: 24, label: 'Unprepared', description: 'Little or no preparation is evident in the assessed guidance, setup, and checks.' },
  { id: 'basic', min: 25, max: 49, label: 'Limited', description: 'A few foundations are present, but important support for AI development is missing.' },
  { id: 'non-production', min: 50, max: 74, label: 'Reasonable', description: 'Useful context, setup, and checks are in place, with meaningful gaps still to address.' },
  { id: 'strong', min: 75, max: 100, label: 'Strong', description: 'Strong context, reproducible setup, and trustworthy feedback support effective AI development.' },
];
export const scoreBand = value => SCORE_BANDS.find(b => value >= b.min && value <= b.max);
export const inlineRustTests = file => file.path.endsWith('.rs') && /#\s*\[\s*(?:(?:tokio|async_std)::)?test\s*\]/.test(file.content.replace(/\/\*[^]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''));
export function summarizeScore(checks, riskAssessments = []) {
  const normalized = RUBRIC.map(rule => {
    const check = checks.find(c => c.id === rule.id);
    const status = ['pass', 'partial', 'fail', 'unknown'].includes(check?.status) ? check.status : 'unknown';
    const review = !!(rule.review || check?.review);
    return { ...rule, status, earned: status === 'pass' ? rule.weight : status === 'partial' ? rule.weight / 2 : 0, reason: check?.reason || 'Not assessed.', evidence: check?.evidence || [], source: check?.fallback ? 'Deterministic fallback' : review && check?.reviewed ? 'Copilot assessment' : rule.review ? 'Copilot assessment' : 'File inspection', ...(check?.fallback ? { fallback: true } : {}), ...(check?.blocker ? { blocker: check.blocker } : {}), ...(review ? { review: true, reviewed: check?.reviewed === true } : {}) };
  });
  const baseEarned = normalized.reduce((n,c) => n+c.earned,0), unknownPoints = normalized.filter(c => c.status === 'unknown').reduce((n,c) => n+c.weight,0);
  const risks = scoreRisks(normalized, riskAssessments);
  const afterDeductions = Math.max(0, baseEarned-risks.deductionTotal), earned = Math.min(afterDeductions, risks.ceiling), value = Math.round(earned);
  return { version: RUBRIC_VERSION, value, earned, baseEarned, ...risks, ceilingReduction: afterDeductions-earned, total: 100, band: scoreBand(value), bands: SCORE_BANDS, unknownPoints, assessedChecks: normalized.filter(c => c.status !== 'unknown').length, totalChecks: RUBRIC.length, provisional: unknownPoints > 0 || risks.riskUnknownCount > 0, hasFailingCI: normalized.some(c => c.id === 'ci-health' && c.status === 'fail'), checks: normalized };
}
const FALLBACKS = {
  'instruction-entry': 'Find useful, discoverable operational guidance in supplied project instructions or README/contribution documentation. A specific agent filename is unnecessary; TODO-only or generic placeholder text does not pass.',
  readme: 'Does supplied project orientation explain what this project does, beyond a title or placeholder? Equivalent entry-point documentation can satisfy this capability.',
  'build-manifest': 'Establish an actual usable build/dependency/runtime declaration from supported manifests or explicit dependency-free project configuration, not a filename alone.',
  'runtime-version': 'Establish the project runtime/toolchain version from an applicable manifest, version file or environment declaration. A package release version is not a runtime pin.',
  lockfile: 'Establish appropriate dependency reproducibility from supplied lock/pinned dependency configuration, or explicit evidence that the project has no external dependencies. Do not require unnecessary lockfiles; a filename alone cannot prove valid dependency resolution.',
  'setup-command': 'Trace the documented project setup command to supplied manifests/tool configuration or wrapper implementation. Establish working directory and prerequisites. Familiar command words without matching project configuration are insufficient. A dependency-free project may have a supported direct run/build path. Never claim successful execution.',
  'test-files': 'Identify actual test declarations with assertion/behavior checks in supplied files, including inline or unfamiliar language conventions. A test filename, empty body or comments alone do not pass. Do not claim executed case counts.',
  'test-command': 'Trace a test command to the supplied runner configuration or wrapper and real intended tests. No-op print/echo, empty checks, wrong cwd, swallowed failures, or a script name alone do not establish a useful command. Unread implementation remains unknown.',
  'static-checks': 'Trace a lint or type-check command to the applicable tool/configuration or complete wrapper source. A generic script name, dependency alone, formatter that only rewrites files, no-op print or research example is insufficient.',
  'ci-workflow': 'Establish a real automated validation path in the supplied CI configuration, resolving its command/tool and intended checks. Empty jobs, deployment-only workflows and optional diagnostic steps are insufficient. Equivalent CI providers are acceptable.',
  'ci-health': 'Associate the supplied same-commit CI run and job/step evidence with actual relevant validation configuration. Cite the CI records and command configuration. A successful deployment, run title, incomplete evidence or swallowed check failure does not establish passing validation. Never infer executed test counts.',
  'contribution-guide': 'Establish an actionable contribution/check workflow in supplied documentation, not a particular filename or generic TODO text.',
};
export function scoreSnapshot(snapshot) {
  const capabilities = inspectCapabilities(snapshot);
  return summarizeScore(RUBRIC.map(rule => {
    const observed = capabilities[rule.id];
    return { ...rule, ...(observed || {status:'unknown',reason:'Needs a grounded Copilot content assessment.',evidence:[]}), ...(!rule.review && observed?.status === 'unknown' ? { review:true } : {}) };
  }));
}
export const fallbackCriterion = id => FALLBACKS[id];
