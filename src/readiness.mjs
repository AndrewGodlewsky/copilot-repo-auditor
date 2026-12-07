import { createHash } from 'node:crypto';
import { inspectableEntry, patterns } from './github.mjs';
import { agentTextKind } from './inventory.mjs';
import { textMetrics } from './file-metrics.mjs';

const definitions = [];
const add = (id, group, label, kind, scope, pattern, objectives) => definitions.push({ id, group, label, kind, scope, pattern, objectives });
const path = (id, group, label, pattern, objectives) => add(id, group, label, 'path', null, pattern, objectives);
const content = (id, group, label, scope, pattern, objectives) => add(id, group, label, 'content', scope, pattern, objectives);
const metric = (id, group, label, objectives) => add(id, group, label, 'metric', null, null, objectives);
const unavailable = (id, group, label, objectives) => add(id, group, label, 'unavailable', null, null, objectives);

path('instruction-entry-points', 'Guidance', 'Agent instruction entry points', patterns.instructions, ['Does the intended agent discover these files in its actual client?', 'Is project-specific guidance available without requiring every provider format?']);
metric('instruction-size', 'Guidance', 'Instruction bytes, characters, and lines', ['Is essential guidance concise, with detailed material linked or scoped?', 'Does the text add information beyond code and enforced checks? Do not apply a universal AGENTS.md line cutoff.']);
metric('instruction-budget', 'Guidance', 'Instruction context budget', ['Consider the intended client and ancestor instruction chain; a per-file size is not the full context budget.', 'Codex has a configurable default 32 KiB project instruction budget; Claude recommends under 200 lines per CLAUDE.md, not a universal hard cap. Copilot code review removed its former 4,000-character cap in June 2026.']);
content('instruction-scope', 'Guidance', 'Scoped instructions and globs', 'guidance', /applyTo\s*:|paths\s*:|globs\s*:|alwaysApply\s*:/, ['Do scope patterns match the relevant files?', 'Are narrow rules kept out of unrelated tasks, without conflicting with root guidance?']);
content('instruction-links', 'Guidance', 'Instruction references and imports', 'guidance', /\[[^\]]+\]\([^)]+\)|^@[^\s]+/m, ['Do referenced local paths exist in the supplied evidence?', 'Are important details reachable without a long chain of indirection? Do not claim uninspected links are broken.']);
metric('instruction-duplicates', 'Guidance', 'Duplicate instruction files', ['Do copies duplicate rules or drift across providers?', 'Would one authoritative file or a supported reference reduce maintenance, while preserving client discovery?']);
metric('instruction-consistency', 'Guidance', 'Instruction consistency', ['Do instructions agree with sampled scripts, paths, and CI?', 'Identify concrete conflicting commands or constraints; do not infer conflict from multiple files alone.']);
content('instruction-commands', 'Guidance', 'Concrete agent commands', 'guidance', /\b(?:npm|pnpm|yarn|uv|pytest|cargo|go test|dotnet|mvn|make|just)\b/, ['Are setup, targeted validation, and full validation commands actionable?', 'Do they match actual scripts and state the relevant working directory or prerequisites?']);
content('instruction-enforcement', 'Guidance', 'References to executable checks', 'guidance', /\b(?:lint|format|type.?check|compiler|schema|test|CI)\b/i, ['Are mechanical rules enforced by existing checks rather than repeated in prose?', 'Keep concise judgment calls and non-obvious constraints; do not delete useful instructions based on presence alone.']);
content('instruction-maintenance', 'Guidance', 'Instruction maintenance cues', 'guidance', /\b(?:update|maintain|owner|review|generated|source of truth)\b/i, ['Is there a clear authority for instructions and a way to update them with code?', 'Look for observed stale claims; file age or maintenance wording alone does not prove freshness.']);

path('project-purpose', 'Context', 'Project overview', /(^|\/)README[^/]*$/i, ['Can an agent identify what the project does and its users?', 'Are the primary entry point and a working example discoverable?']);
path('component-map', 'Context', 'Architecture and component map', /(^|\/)(ARCHITECTURE[^/]*|.*architecture.*\.md|.*design.*\.md)$/i, ['Explain responsibilities and interactions, not just a directory listing.', 'Check descriptions against supplied source paths and interfaces.']);
path('decisions-invariants', 'Context', 'Decisions and invariants', /(^|\/)(adrs?|decisions)\/|(^|\/)ADR[-_.]|architecture|design/i, ['Are non-obvious tradeoffs and invariants explained?', 'Can those invariants be checked by types, tests, or lints where appropriate?']);
path('domain-contracts', 'Context', 'Domain terminology and contracts', /glossary|openapi|swagger|\.proto$|\.graphql$|schema\.json$/i, ['Are important terms and input/output contracts unambiguous?', 'Do schemas and examples match the implementation and versioning rules?']);
path('representative-examples', 'Context', 'Representative implementation examples', /(^|\/)(examples?|samples?|fixtures)\//i, ['Do examples demonstrate the intended patterns with realistic inputs?', 'Are they maintained or validated, and clearly distinguished from production code?']);
content('documentation-navigation', 'Context', 'Documentation navigation', 'docs', /\[[^\]]+\]\([^)]+\)/, ['Can an agent find setup, architecture, and validation without reading every document?', 'Are links relevant and local targets supported by supplied evidence?']);
content('generated-boundaries', 'Context', 'Generated and vendored boundaries', 'docs', /\b(?:generated|do not edit|vendor|regenerat)\b/i, ['Are generated outputs and their source of truth clear?', 'Is the regeneration/check command available rather than relying on manual editing?']);

path('dependency-manifests', 'Setup', 'Build and dependency manifests', patterns.manifest, ['Do manifests describe the components needed for the task?', 'Are project-specific build steps or nonstandard package locations explained?']);
path('runtime-pins', 'Setup', 'Runtime version files', /(^|\/)(\.nvmrc|\.node-version|\.python-version|\.tool-versions|rust-toolchain(?:\.toml)?|global\.json|mise\.toml)$/i, ['Are runtime requirements reproducible and compatible across local setup and CI?', 'Also inspect version fields in manifests; a separate version file is optional.']);
content('package-manager', 'Setup', 'Package manager selection', 'config', /"packageManager"\s*:|\bcorepack\b|\b(?:pnpm|yarn|uv|poetry|bundler)\b/i, ['Is the intended package manager and version clear?', 'Avoid conflicting install instructions or mixing incompatible lockfile workflows.']);
path('dependency-locks', 'Setup', 'Dependency lockfiles', patterns.lock, ['Are lockfiles appropriate to this ecosystem and consistent with manifests?', 'Do CI install commands honor them? Presence alone does not establish consistency.']);
content('bootstrap-commands', 'Setup', 'Bootstrap and build commands', 'docs', /\b(?:npm (?:ci|install)|pnpm install|yarn install|uv sync|pip install|cargo build|go mod download|dotnet restore|make setup)\b/, ['Can setup be followed in the right order from a clean checkout?', 'Are build prerequisites, services, and expected results stated without assuming hidden machine state?']);
path('environment-examples', 'Setup', 'Environment variable examples', /(^|\/)(\.env\.(?:example|sample|template)|.*env.*example.*)$/i, ['Are required variables distinguished from optional ones with safe placeholders?', 'Can ordinary development and tests avoid production credentials?']);
path('local-services-data', 'Setup', 'Local services, seed data, and fixtures', /(^|\/)(?:compose|docker-compose)[^/]*\.ya?ml$|(^|\/)(?:fixtures?|seeds?|testdata)\//i, ['Are necessary services and deterministic test data available?', 'Are initialization and cleanup repeatable without contacting production?']);
path('portable-environment', 'Setup', 'Portable development environment', /(^|\/)(Dockerfile[^/]*|devcontainer\.json|flake\.nix|shell\.nix|\.devcontainer\/[^/]+)$/i, ['Does a declared environment match documented local and CI requirements?', 'Is it actually needed for this project? Containers are optional, not automatic readiness points.']);

content('build-entry-point', 'Mechanical checks', 'Build entry point', 'config', /"build"\s*:|\b(?:cargo build|go build|dotnet build|mvn package|make build)\b/, ['Is a build check available where the project needs one?', 'Does it catch meaningful compilation or packaging failures and propagate failure?']);
path('lint-configuration', 'Mechanical checks', 'Lint configuration', /(^|\/)(?:eslint[^/]*|\.eslintrc[^/]*|ruff\.toml|\.ruff\.toml|biome\.jsonc?|\.golangci[^/]*|\.pylintrc)$/i, ['Are lint rules appropriate to this codebase and invoked by normal checks?', 'Prefer catching real errors and enforced conventions over prose-only rules.']);
path('type-configuration', 'Mechanical checks', 'Type and compiler configuration', /(^|\/)(?:tsconfig[^/]*\.json|pyrightconfig\.json|mypy\.ini|Cargo\.toml|go\.mod|[^/]+\.csproj)$/i, ['Do types or compiler checks cover important interfaces and risky values?', 'Assess meaningful strictness and escape hatches in context; do not demand a particular language or checker.']);
path('test-runner-config', 'Mechanical checks', 'Test runner configuration', /(^|\/)(?:pytest\.ini|tox\.ini|conftest\.py|(?:vitest|jest|playwright|cypress)\.config\.[^/]+|package\.json|pyproject\.toml)$/i, ['Does discovery include the intended tests and exclude generated/vendor files?', 'Can the runner exit with a useful result in noninteractive CI?']);
path('formatter-config', 'Mechanical checks', 'Formatter and editor configuration', /(^|\/)(?:\.editorconfig|\.prettier[^/]*|prettier\.config\.[^/]+|biome\.jsonc?|rustfmt\.toml|\.clang-format)$/i, ['Are formatting conventions automatic and consistent?', 'Avoid treating another formatter file as necessary when existing tools already enforce the style.']);
content('check-scope', 'Mechanical checks', 'Check inclusion and exclusions', 'config', /\b(?:include|exclude|testMatch|testIgnore|testPathIgnorePatterns|omit|ignorePatterns)\b/, ['Do checks actually cover production code and important tests?', 'Are exclusions justified, without accidentally hiding risky changes?']);
content('targeted-validation', 'Mechanical checks', 'Focused validation command', 'docs', /--test-name-pattern|--grep|--filter|\bpytest\s+[^\n]*-k\b|\bgo test\s+[^\n]*-run\b|\bcargo test\s+\S+/, ['Can an agent run the relevant file, package, or behavior quickly?', 'Is the full validation command still clear for final checks?']);

metric('test-file-inventory', 'Testing', 'Test-like file inventory', ['Does the test layout make relevant tests discoverable?', 'File counts do not measure cases, coverage, executed tests, or usefulness.']);
metric('test-declarations', 'Testing', 'Sampled test declaration markers', ['Consider parametrization and dynamic discovery before interpreting marker counts.', 'Do not use a test-to-source ratio or a universal test count as a quality threshold.']);
unavailable('runner-collected-count', 'Testing', 'Runner-collected test count', ['An accurate count needs a runner collection result for this commit and configuration.', 'Static markers cannot account for generated, parametrized, filtered, or platform-specific cases.']);
unavailable('executed-test-count', 'Testing', 'Executed test outcomes', ['Actual pass/fail/skip counts need a trusted test report tied to this commit and run.', 'A successful workflow or step name is not proof of a particular number of executed tests.']);
content('test-skip-focus', 'Testing', 'Skip, focus, and todo markers', 'tests', /\b(?:it|test|describe)\.(?:skip|only|todo|fixme)\b|@pytest\.mark\.(?:skip|skipif|xfail)|@(?:Disabled|Ignore)\b|#\[ignore\]/, ['Are focused or skipped tests accidental, temporary, or justified?', 'Check whether CI prevents focused tests; expected failures need an explicit reason and owner.']);
content('test-assertions', 'Testing', 'Behavioral assertion markers', 'tests', /\b(?:assert\w*|expect|should|verify)\s*[.(]|\bassert\s+|assert(?:_eq|_ne)?!/, ['Do assertions check observable outcomes and important state changes?', 'Flag tautologies, empty tests, and implementation-mirroring checks only when supported by cited content.']);
content('test-risk-regressions', 'Testing', 'Failure and regression case cues', 'tests', /\b(?:regression|failure|error|invalid|reject|throw|denied|timeout|unauthori[sz]ed)\b/i, ['Are realistic failure modes and prior bugs protected by meaningful assertions?', 'Compare sampled tests to source behavior; filenames and keywords alone do not establish coverage.']);
content('test-boundaries-properties', 'Testing', 'Boundary and property-test cues', 'tests', /\b(?:empty|null|undefined|overflow|boundary|hypothesis|proptest|quickcheck|given)\b|fast-check|\bfc\.assert/, ['Are boundary inputs, invariants, or useful properties checked?', 'Use property testing when it fits; ordinary example-based tests can be sufficient.']);
content('test-mocks', 'Testing', 'Mock and test-double usage', 'tests', /\b(?:mock|stub|spy|patch|fake)\b|\b(?:jest|vi)\.mock/i, ['Do doubles preserve the important contract of real collaborators?', 'Are integration risks tested somewhere rather than only asserting mock call sequences?']);
content('test-isolation', 'Testing', 'Isolation and cleanup cues', 'tests', /\b(?:beforeEach|afterEach|setUp|tearDown|tmp_path|mkdtemp|fixture|cleanup|useFakeTimers|seed)\b/, ['Can tests run independently and in another order?', 'Are files, clocks, randomness, global state, and service data controlled and cleaned up?']);
content('test-brittleness', 'Testing', 'Snapshot and structural assertion cues', 'tests', /toMatchSnapshot|toMatchInlineSnapshot|toHaveBeenCalled|toHaveBeenNthCalledWith|innerHTML|querySelector/, ['Do checks protect public behavior or overfit incidental implementation details?', 'Are snapshots small, reviewed, and paired with meaningful assertions where needed?']);
metric('test-duplicates', 'Testing', 'Identical sampled test files', ['Do repeated tests protect distinct risks or merely duplicate the same behavior?', 'Some repetition improves clarity; propose pruning only with concrete redundant behavior and retained coverage.']);
metric('test-runtime', 'Testing', 'CI job and step timing', ['Evaluate feedback cost using observed timing and the intended task, not a universal test-count limit.', 'Job and step timings include setup and other commands; do not label them test-suite runtime without evidence.']);
content('test-flakes-retries', 'Testing', 'Retries and fixed waits', 'validation', /\bretries\s*[:=]|--reruns|\bretry\s*[:=(]|waitForTimeout\s*\(|time\.sleep\s*\(|Thread\.sleep\s*\(|setTimeout\s*\(/, ['Are retries masking unstable tests, or a deliberate and visible policy?', 'Prefer controlled state and condition-based waits; flake rates require repeated run history.']);
content('test-coverage', 'Testing', 'Coverage configuration and thresholds', 'config', /\b(?:coverage|nyc|istanbul|lcov|branchCoverage|fail_under)\b|--cov\b/i, ['Which code and branches are included, excluded, or untested?', 'Coverage is execution evidence, not proof of meaningful assertions; do not invent a universal target.']);
content('test-mutation', 'Testing', 'Mutation-test configuration', 'config', /stryker|mutmut|cosmic-ray|pitest|cargo-mutants/i, ['If available, do surviving mutants reveal missing assertions or equivalent/unreachable mutations?', 'Mutation testing is optional, and a score without scope and execution evidence is insufficient.']);

content('ci-triggers', 'CI feedback', 'CI trigger declarations', 'workflow', /pull_request|push:|workflow_dispatch|merge_group/, ['Are relevant changes validated at the right points in the contribution workflow?', 'Could path filters or event conditions skip important validation?']);
metric('ci-commit-outcomes', 'CI feedback', 'Workflow outcomes at the audited commit', ['Distinguish successful, failing, cancelled, pending, and skipped work.', 'A workflow result is tied to this commit; it does not establish test coverage or future stability.']);
metric('ci-step-evidence', 'CI feedback', 'CI job and step evidence', ['Check which validation-related steps completed and their outcomes.', 'Step names are labels; corroborate them with sampled workflow commands before claiming validation ran.']);
path('test-report-files', 'CI feedback', 'Test report and artifact declarations', /(^|\/)(?:junit[^/]*\.xml|test-results[^/]*\.json|coverage[^/]*\.json|lcov\.info|.*\.trx)$/i, ['Reports need commit, attempt, framework, and configuration provenance.', 'Tracked report files may be stale; this audit does not download or authenticate CI artifacts.']);
content('ci-parallelism', 'CI feedback', 'Matrix, sharding, and parallelism', 'workflow', /\b(?:matrix|shard|max-parallel|parallelism)\b/i, ['Does parallelism shorten useful feedback without hiding platform-specific failures?', 'Check shard coverage and test isolation; more jobs are not inherently better.']);
content('ci-failure-propagation', 'CI feedback', 'Failure propagation and timeouts', 'validation', /continue-on-error|allow_failure|timeout-minutes|\|\|\s*(?:true|exit 0)|passWithNoTests|always\(\)/, ['Do failed checks fail the workflow rather than being swallowed?', 'Are timeouts sensible and diagnostic artifacts preserved when checks fail?']);
unavailable('required-checks', 'CI feedback', 'Required checks and branch rules', ['Required-check enforcement must be read from repository rules/settings with appropriate access.', 'A workflow file or CODEOWNERS file alone cannot prove branch protection or required review.']);
content('ci-permissions', 'CI feedback', 'Workflow permissions and action pins', 'workflow', /permissions:|uses:\s*\S+@\S+|pull_request_target/, ['Are workflow permissions limited to what the job needs?', 'Review untrusted pull-request handling and third-party action integrity, including SHA pins or supported dependency lockfiles.']);

path('contribution-workflow', 'Change safety', 'Contribution workflow', /(^|\/)CONTRIBUTING[^/]*$|pull_request_template/i, ['Are validation and submission expectations clear and executable?', 'Keep process proportionate to this repository and its risks.']);
path('code-ownership', 'Change safety', 'Ownership and review routing', /(^|\/)CODEOWNERS$|(^|\/)OWNERS$/i, ['Can an agent route questions or risky changes to the right maintainers?', 'Ownership files are not proof that review is enforced.']);
path('compatibility-contracts', 'Change safety', 'Compatibility and versioning', /(^|\/)(?:CHANGELOG|CHANGES|VERSION|API)[^/]*$|openapi|schema\.json$/i, ['Are public interfaces and compatibility promises clear?', 'Do tests or schemas protect those promises where relevant?']);
path('migration-rollback', 'Change safety', 'Migrations and rollback guidance', /(^|\/)(?:migrations?|rollback)\/|migration[^/]*\.md$/i, ['Are data changes repeatable and compatible with deployment sequencing?', 'Look for validation and recovery guidance when migrations exist; do not require migrations in unrelated projects.']);
path('security-boundaries', 'Change safety', 'Security and secret-handling guidance', /(^|\/)(?:SECURITY[^/]*|\.gitignore|\.gitleaks[^/]*|\.secrets\.baseline)$/i, ['Are privileged operations, sensitive data, and credential boundaries clear?', 'Ignore rules and guidance alone do not prove secrets are absent or controls are effective.']);
path('release-validation', 'Change safety', 'Release and deployment validation', /(^|\/)(?:release|deploy)[^/]*\.(?:ya?ml|md|sh)$|^\.github\/workflows\/.*(?:release|deploy).*\.ya?ml$/i, ['Are release artifacts checked and tied to the reviewed source?', 'Is release validation distinct from local development and appropriate to this project?']);

export const READINESS_CHECKLIST = definitions.map(({ id, group, label, objectives, kind }) => ({ id, group, label, objectives, requiresExternalEvidence: kind === 'unavailable' }));
export const READINESS_NOTE = 'Signals are observations, not pass/fail grades. Optional tools are not requirements. Pattern matches can occur in comments or examples. Unread or truncated files cannot establish absence. Copilot assesses quality separately; this checklist does not add points to the 18-check score.';
const codeFile = path => /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|cs|rb|php|swift|cpp|c|h)$/.test(path);
export const testCodeFile = path => patterns.tests.test(path) && codeFile(path);
const declaration = /\b(?:test|it)(?:\.(?:skip|only|todo|each|concurrent|serial))*\s*\(|^\s*(?:async\s+)?def\s+test_\w+\s*\(|^\s*func\s+Test\w+\s*\(|#\s*\[\s*(?:(?:tokio|async_std)::)?test\s*\]|@(?:Test|ParameterizedTest)\b/gm;
function duplicateGroups(files) {
  const groups = new Map();
  for (const file of files.filter(f => !f.truncated && f.content.trim())) {
    const hash = createHash('sha256').update(file.content).digest('hex');
    groups.set(hash, [...(groups.get(hash) || []), file.path]);
  }
  return [...groups.values()].filter(paths => paths.length > 1);
}
export function inspectReadiness(snapshot) {
  const entries = snapshot.entries.filter(inspectableEntry), paths = entries.map(e => e.path);
  const files = snapshot.files.filter(f => paths.includes(f.path)), complete = snapshot.coverage.treeComplete;
  const guidance = path => ['instructions', 'rule', 'skill'].includes(agentTextKind(path));
  const scopes = {
    guidance,
    docs: path => guidance(path) || patterns.context.test(path),
    tests: testCodeFile,
    workflow: path => patterns.workflow.test(path),
    config: path => patterns.manifest.test(path) || patterns.qualityConfig.test(path) || patterns.workflow.test(path),
    validation: path => testCodeFile(path) || patterns.manifest.test(path) || patterns.qualityConfig.test(path) || patterns.workflow.test(path),
  };
  const ref = (path, line) => ({ path, ...(line ? { line } : {}), url: snapshot.repository.url ? `${snapshot.repository.url}/blob/${snapshot.repository.sha}/${path.split('/').map(encodeURIComponent).join('/')}${line ? `#L${line}` : ''}` : '' });
  const instructions = entries.filter(e => guidance(e.path)).map(e => {
    const f = files.find(f => f.path === e.path), metrics = f?.metrics || (f && !f.truncated ? textMetrics(f.content) : null);
    return { path: e.path, bytes: Number.isSafeInteger(e.size) ? e.size : metrics?.bytes ?? null, lines: metrics?.lines ?? null, characters: metrics?.characters ?? null, nonBlankLines: metrics?.nonBlankLines ?? null, inspection: f ? f.truncated ? 'excerpt' : 'read' : 'not-read' };
  });
  const testFiles = files.filter(f => testCodeFile(f.path)), instructionFiles = files.filter(f => guidance(f.path));
  const testDuplicates = duplicateGroups(testFiles), instructionDuplicates = duplicateGroups(instructionFiles);
  const tests = { filesObserved: paths.filter(testCodeFile).length, treeComplete: complete, filesSampled: testFiles.length, completeFilesSampled: testFiles.filter(f => !f.truncated).length, declarationMarkers: testFiles.reduce((n, f) => n + [...f.content.matchAll(declaration)].length, 0), runnerCollected: null, executed: null, duplicateGroups: testDuplicates,
    note: 'File counts and lexical declaration markers are not executed test counts. Parametrized cases, inline tests, comments, and unsupported languages can change actual counts. Runtime cost, flakiness, and test value cannot be inferred from counts alone.' };
  const jobs = snapshot.ci.runs.flatMap(r => (r.jobs || []).map(job => ({ workflow: r.name, ...job })));
  const measuredSteps = jobs.flatMap(j => j.steps || []).filter(s => Number.isFinite(s.durationSeconds));
  const observations = {
    'instruction-size': { count: instructions.length, detail: `${instructions.length} instruction/rule/skill files observed; ${instructions.filter(f => f.lines !== null).length} have whole-file line measurements. No universal length threshold is applied.`, evidence: instructions.slice(0, 3).map(f => ref(f.path)) },
    'instruction-budget': { count: instructions.length, detail: 'Per-file sizes are available below. Actual client-loaded ancestor chains, imports, global instructions, and configured context limits were not resolved.', status: 'unknown', evidence: instructions.slice(0, 3).map(f => ref(f.path)) },
    'instruction-duplicates': { count: instructionDuplicates.length, detail: `${instructionDuplicates.length} groups of byte-identical, complete sampled instruction files. Similarity and usefulness need content review.`, evidence: instructionDuplicates.flat().slice(0, 3).map(p => ref(p)) },
    'instruction-consistency': { count: instructionFiles.length, detail: `${instructionFiles.length} guidance excerpts available for comparison with sampled manifests and code. No automatic semantic consistency verdict.`, evidence: instructionFiles.slice(0, 3).map(f => ref(f.path)) },
    'test-file-inventory': { count: tests.filesObserved, detail: `${tests.filesObserved} recognized test-like code files in the observed tree; ${tests.filesSampled} sampled. Inline and unconventional tests may be omitted.`, evidence: paths.filter(testCodeFile).slice(0, 3).map(p => ref(p)) },
    'test-declarations': { count: tests.declarationMarkers, detail: `${tests.declarationMarkers} lexical declaration markers in ${testFiles.length} sampled test files. Not a collected or executed count.`, evidence: testFiles.slice(0, 3).map(f => ref(f.path)) },
    'test-duplicates': { count: testDuplicates.length, detail: `${testDuplicates.length} groups of byte-identical, complete sampled test files. This is a review lead, not proof of redundant behavior or test bloat.`, evidence: testDuplicates.flat().slice(0, 3).map(p => ref(p)) },
    'test-runtime': { count: measuredSteps.length, detail: `${measuredSteps.length} step timings from ${jobs.length} inspected CI jobs. These include setup and non-test work; actual test-suite duration remains unverified.`, evidence: jobs.slice(0, 3).map(j => ({ path: j.name, url: j.url })) },
    'ci-commit-outcomes': { count: snapshot.ci.runs.length, detail: `${snapshot.ci.runs.length} workflow outcomes at this commit; ${snapshot.ci.available ? 'available' : 'unavailable'} API evidence${snapshot.ci.partial ? ', partial run listing' : ''}.`, evidence: snapshot.ci.runs.slice(0, 3).map(r => ({ path: r.name, url: r.url })) },
    'ci-step-evidence': { count: jobs.length, detail: `${jobs.length} CI jobs inspected. Step names/outcomes can corroborate workflow declarations, but do not establish test counts.`, evidence: jobs.slice(0, 3).map(j => ({ path: j.name, url: j.url })) },
  };
  const checks = definitions.map(({ id, group, label, kind, scope, pattern, objectives }) => {
    let observation;
    if (kind === 'unavailable') observation = { status: 'unknown', count: null, detail: 'Not collected by this read-only audit. Requires runner output, authenticated artifacts, or repository settings beyond the available evidence.', evidence: [] };
    else if (kind === 'metric') { const measured = observations[id]; observation = { status: measured.count ? 'observed' : 'unknown', ...measured }; }
    else if (kind === 'path') {
      const found = paths.filter(p => pattern.test(p));
      observation = { status: found.length ? 'observed' : complete ? 'not-observed' : 'unknown', count: found.length, detail: `${found.length} matching paths in the ${complete ? 'complete' : 'partial'} observed tree. Filename matches do not prove configuration or quality.`, evidence: found.slice(0, 3).map(p => ref(p)) };
    } else {
      const candidates = paths.filter(scopes[scope]), sampled = files.filter(f => scopes[scope](f.path));
      const matches = sampled.flatMap(f => f.content.split('\n').flatMap((line, i) => pattern.test(line) ? [{ path: f.path, line: i + 1 }] : []));
      const missing = !complete || !candidates.length || candidates.some(p => !sampled.some(f => f.path === p && !f.truncated));
      observation = { status: matches.length ? 'observed' : missing ? 'unknown' : 'not-observed', count: matches.length, detail: `${matches.length} matching lines in ${sampled.length} sampled relevant files. ${missing ? 'Relevant content is missing or excerpted; absence is not established.' : 'No unseen relevant content was identified by this scope matcher.'} Lexical cues need interpretation.`, evidence: matches.slice(0, 3).map(m => ref(m.path, m.line)) };
    }
    return { id, group, label, objectives, observation, assessment: { status: 'unknown', reason: 'Copilot has not assessed this item.', action: '', evidence: [] } };
  });
  return { version: '0.6.0', researchedAt: '2026-12-05', checks, instructions, tests, ciTiming: { jobsObserved: jobs.length, stepsWithTiming: measuredSteps.length }, note: READINESS_NOTE };
}
