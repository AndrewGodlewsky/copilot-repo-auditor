import { patterns, inspectableEntry } from './github.mjs';

// Weights describe product priorities, not empirically calibrated success probabilities.
export const RUBRIC_VERSION = '0.3.2';
export const RUBRIC = [
  { id: 'instruction-entry', category: 'instructions', label: 'Discoverable agent instructions', weight: 5 },
  { id: 'instruction-quality', category: 'instructions', label: 'Accurate, scoped, actionable instructions', weight: 15, review: true, criterion: 'Instructions give an AI developer accurate commands, paths, and non-obvious constraints, agree with sampled configuration, and scope rules appropriately. They reduce avoidable discovery and conflicting or redundant context. Judge usefulness to the intended agents, not adoption of a particular provider format or measured token savings.' },
  { id: 'readme', category: 'context', label: 'Project overview available', weight: 5 },
  { id: 'context-quality', category: 'context', label: 'Useful architecture and domain context', weight: 10, review: true, criterion: 'Sampled documentation explains intended product behavior, domain meaning, important architecture decisions and invariants, and representative entry points. An AI developer should be able to align a change with project intent and know what a correct result looks like without rediscovering undocumented assumptions.' },
  { id: 'build-manifest', category: 'setup', label: 'Build or dependency manifest present', weight: 3 },
  { id: 'runtime-version', category: 'setup', label: 'Runtime version declared', weight: 3 },
  { id: 'lockfile', category: 'setup', label: 'Dependency lockfile present', weight: 4 },
  { id: 'setup-command', category: 'setup', label: 'Setup command documented', weight: 5 },
  { id: 'environment-guide', category: 'setup', label: 'Environment and service requirements explained', weight: 5, review: true, criterion: 'Required configuration, local services, fixtures, or initialization are explained, or evidence establishes that no extra setup is needed. Never require services the project does not use.' },
  { id: 'test-files', category: 'validation', label: 'Project test files present', weight: 3 },
  { id: 'test-command', category: 'validation', label: 'Discoverable test command', weight: 4 },
  { id: 'static-checks', category: 'validation', label: 'Lint or type-check command available', weight: 3, fallbackCriterion: 'File inspection could not resolve this check. Determine whether supplied project instructions, configuration, or source establish a runnable lint or type-check command, including custom wrapper commands. Cite the exact command and evidence of what it checks. A formatter that only rewrites files, a tool dependency alone, a generic check name, or an unrelated research example is insufficient. Do not claim execution. Missing or truncated evidence must remain unknown, not fail. A supported command earns pass; a demonstrably broken or placeholder command earns fail.' },
  { id: 'ci-workflow', category: 'validation', label: 'GitHub Actions workflow configured', weight: 2 },
  { id: 'ci-health', category: 'validation', label: 'Available workflows pass at this commit', weight: 3 },
  { id: 'test-quality', category: 'validation', label: 'Meaningful behavioral tests', weight: 15, review: true, criterion: 'Sampled tests give an AI developer trustworthy feedback on intended behavior, domain invariants, and important failure or boundary cases. Consider relevance to sampled source, brittle or redundant assertions, and the ability to validate a focused change. Do not infer full coverage, execution, runtime cost, or production fitness from counts or unrelated CI success.' },
  { id: 'conventions', category: 'boundaries', label: 'Clear coding and test conventions', weight: 5, review: true, criterion: 'Applicable coding/testing conventions or representative patterns are discoverable and consistent. Prefer existing enforced checks over duplicated prose.' },
  { id: 'change-boundaries', category: 'boundaries', label: 'Important change constraints explained', weight: 5, review: true, criterion: 'Relevant production expectations and change constraints, such as public compatibility, data integrity, security boundaries, migrations, generated code, and module responsibilities, are discoverable and supported by checks where possible. Assess only applicable risks; do not invent requirements for workflows the project does not have.' },
  { id: 'contribution-guide', category: 'boundaries', label: 'Contribution workflow documented', weight: 5 },
];
export const SCORE_BANDS = [
  { id: 'poor', min: 0, max: 24, label: 'Unprepared', description: 'Little or no preparation is evident in the assessed guidance, setup, and checks.' },
  { id: 'basic', min: 25, max: 49, label: 'Limited', description: 'A few foundations are present, but important support for AI development is missing.' },
  { id: 'non-production', min: 50, max: 74, label: 'Reasonable', description: 'Useful context, setup, and checks are in place, with meaningful gaps still to address.' },
  { id: 'strong', min: 75, max: 100, label: 'Strong', description: 'Strong context, reproducible setup, and trustworthy feedback support effective AI development.' },
];
export const scoreBand = value => SCORE_BANDS.find(b => value >= b.min && value <= b.max);
export const inlineRustTests = file => file.path.endsWith('.rs') && /#\s*\[\s*(?:(?:tokio|async_std)::)?test\s*\]/.test(file.content.replace(/\/\*[^]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''));
export function summarizeScore(checks) {
  const normalized = RUBRIC.map(rule => {
    const check = checks.find(c => c.id === rule.id);
    const status = ['pass', 'partial', 'fail', 'unknown'].includes(check?.status) ? check.status : 'unknown';
    const review = rule.review || !!(rule.fallbackCriterion && check?.review);
    return { ...rule, status, earned: status === 'pass' ? rule.weight : status === 'partial' ? rule.weight / 2 : 0, reason: check?.reason || 'Not assessed.', evidence: check?.evidence || [], source: rule.review || review && check?.reviewed ? 'Copilot assessment' : 'File inspection', ...(review ? { review: true, reviewed: check?.reviewed === true } : {}) };
  });
  const earned = normalized.reduce((n, c) => n + c.earned, 0), unknownPoints = normalized.filter(c => c.status === 'unknown').reduce((n, c) => n + c.weight, 0);
  const value = Math.round(earned);
  return { version: RUBRIC_VERSION, value, earned, total: 100, band: scoreBand(value), bands: SCORE_BANDS, unknownPoints, assessedChecks: normalized.filter(c => c.status !== 'unknown').length, totalChecks: RUBRIC.length, provisional: unknownPoints > 0, hasFailingCI: normalized.some(c => c.id === 'ci-health' && c.status === 'fail'), checks: normalized };
}
export function scoreSnapshot(snapshot) {
  const entries = snapshot.entries.filter(inspectableEntry), paths = entries.map(e => e.path), complete = snapshot.coverage.treeComplete;
  const files = snapshot.files.filter(f => paths.includes(f.path));
  const checks = RUBRIC.map(c => ({ ...c, status: 'unknown', reason: c.review ? 'Needs a grounded Copilot content assessment.' : 'Not assessed.', evidence: [] }));
  const ref = (path, line = 1) => ({ path, line, url: `${snapshot.repository.url}/blob/${snapshot.repository.sha}/${path.split('/').map(encodeURIComponent).join('/')}#L${line}` });
  const set = (id, status, reason, evidence = []) => Object.assign(checks.find(c => c.id === id), { status, reason, evidence });
  const matching = pattern => paths.filter(p => pattern.test(p));
  function presence(id, pattern) {
    const matches = matching(pattern);
    set(id, matches.length ? 'pass' : complete ? 'fail' : 'unknown', matches.length ? 'A matching project file is present; content quality is assessed separately.' : complete ? 'No matching project file was found in the inspected tree.' : 'The partial tree cannot establish absence.', matches.slice(0, 2).map(p => ref(p)));
  }
  function content(id, candidates, predicate) {
    const read = files.filter(f => candidates.includes(f.path));
    for (const file of read) {
      const result = predicate(file);
      if (result) { set(id, 'pass', 'Supporting text or configuration was found; the command was not executed.', [ref(file.path, Number.isInteger(result) ? result : 1)]); return; }
    }
    const missing = [...new Set(candidates)].filter(p => !read.some(f => f.path === p)), truncated = read.filter(f => f.truncated).map(f => f.path), invalid = read.filter(f => /(^|\/)package\.json$/.test(f.path) && !json(f)).map(f => f.path);
    const limits = [!complete && 'The file tree is incomplete.', ...[[missing, 'Not sampled or unreadable'], [truncated, 'Truncated'], [invalid, 'Invalid JSON']].filter(([paths]) => paths.length).map(([paths, label]) => `${label}: ${paths.slice(0, 3).join(', ')}${paths.length > 3 ? ` and ${paths.length - 3} more` : ''}.`)].filter(Boolean);
    set(id, limits.length ? 'unknown' : 'fail', limits.length ? `No recognized evidence was found in the available excerpts. ${limits.join(' ')} Inspect the relevant complete files to resolve this check.` : 'The inspected relevant files do not provide this evidence.');
  }
  const json = file => { try { return JSON.parse(file.content); } catch { return null; } };
  const lineMatch = (file, expression) => { const index = file.content.split('\n').findIndex(line => expression.test(line)); return index < 0 ? false : index + 1; };
  const docs = matching(patterns.context).concat(matching(patterns.instructions));
  const packages = matching(/(^|\/)package\.json$/);
  const manifests = matching(patterns.manifest);
  const usableScript = command => typeof command === 'string' && command.trim() && !/^(?:echo\b|exit\b|true\b|false\b)|no test specified/i.test(command.trim());
  const script = (file, names) => /(^|\/)package\.json$/.test(file.path) && Object.entries(json(file)?.scripts || {}).some(([name, command]) => names.test(name) && usableScript(command));
  function documentedPackageCommand(file, names) {
    const packagePath = packages.filter(p => file.path.startsWith(p.slice(0, -'package.json'.length))).sort((a, b) => b.length - a.length)[0];
    const manifest = files.find(f => f.path === packagePath);
    if (!manifest) return false;
    const scripts = json(manifest)?.scripts || {};
    const lines = file.content.split('\n');
    const index = lines.findIndex(line => [...line.matchAll(/\b(?:npm|pnpm|yarn)\s+(?:run\s+)?([a-z0-9:_-]+)/gi)].some(([, name]) => names.test(name) && usableScript(scripts[name])));
    return index < 0 ? false : index + 1;
  }
  presence('instruction-entry', patterns.instructions);
  content('readme', matching(/(^|\/)README(?:\.[^/]*)?$/i), f => f.content.replace(/<!--[^]*?-->/g, '').trim().length > 0);
  presence('build-manifest', patterns.manifest);
  content('runtime-version', [...manifests, ...matching(/(^|\/)(\.python-version|rust-toolchain(?:\.toml)?)$/)], f => {
    if (/(^|\/)package\.json$/.test(f.path)) return Object.values(json(f)?.engines || {}).some(v => typeof v === 'string' && /\d/.test(v));
    if (/(^|\/)(\.nvmrc|\.node-version|\.python-version|rust-toolchain(?:\.toml)?)$/.test(f.path)) return /\d/.test(f.content);
    return lineMatch(f, /requires-python\s*=\s*["'][^"']*\d|rust-version\s*=\s*["']\d|^go\s+\d|FROM\s+\S+:\d|"version"\s*:\s*"\d/);
  });
  presence('lockfile', patterns.lock);
  content('setup-command', docs, f => lineMatch(f, /\b(?:npm (?:ci|install)|pnpm (?:install|i)\b|yarn(?: install)?\b|uv sync|pip3? install|poetry install|cargo build|go mod download|bundle install|dotnet restore|mvn (?:install|package)|make setup)\b/));
  presence('test-files', patterns.tests);
  if (!matching(patterns.tests).length) {
    const inline = files.find(inlineRustTests);
    if (inline) set('test-files', 'pass', 'Inline Rust test markers were found in project source; assertion quality is reviewed separately.', [ref(inline.path, lineMatch(inline, /#\s*\[/) || 1)]);
    else if (paths.some(p => p.endsWith('.rs') && !files.some(f => f.path === p && !f.truncated))) set('test-files', 'unknown', 'Inline Rust tests could exist in source that was not fully inspected.');
  }
  content('test-command', [...docs, ...packages, ...manifests], f => script(f, /^test(?::|$)/) || (!packages.includes(f.path) && (documentedPackageCommand(f, /^test(?::|$)/) || lineMatch(f, /\b(?:node --test|pytest|python -m (?:pytest|unittest)|cargo test|go test|dotnet test|mvn test|bundle exec (?:rspec|rake test)|make test)\b/))));
  content('static-checks', [...docs, ...packages, ...manifests], f => script(f, /^(?:lint|typecheck|type-check|check|validate)(?::|$)/) || (!packages.includes(f.path) && (documentedPackageCommand(f, /^(?:lint|typecheck|type-check|check|validate)(?::|$)/) || lineMatch(f, /\b(?:eslint|ruff check|mypy|cargo clippy|golangci-lint|dotnet format|tsc --noEmit|make lint)\b/))));
  const staticChecks = checks.find(c => c.id === 'static-checks');
  if (staticChecks.status === 'unknown') staticChecks.review = true;
  presence('ci-workflow', patterns.workflow);
  const failures = snapshot.ci.runs.filter(r => ['failure', 'timed_out', 'action_required', 'startup_failure'].includes(r.conclusion));
  if (failures.length) set('ci-health', 'fail', 'A workflow failed at the inspected commit.', failures.map(r => ({ path: r.name || 'Workflow', url: r.url })));
  else if (snapshot.ci.available && !snapshot.ci.partial && snapshot.ci.runs.length && snapshot.ci.runs.every(r => r.status === 'completed' && r.conclusion === 'success')) set('ci-health', 'pass', 'The available workflows succeeded at this commit. This does not establish that tests ran.', snapshot.ci.runs.slice(0, 3).map(r => ({ path: r.name || 'Workflow', url: r.url })));
  else set('ci-health', 'unknown', 'No complete set of successful workflow results is available at this commit.');
  content('contribution-guide', matching(/(^|\/)CONTRIBUTING(?:\.[^/]*)?$/i), f => f.content.replace(/<!--[^]*?-->/g, '').trim().length > 0);
  return summarizeScore(checks);
}
