import { fileEvidence } from './audit.mjs';
import { patterns } from './patterns.mjs';
import { summarizeScore, inlineRustTests } from './score.mjs';
import { sourceText } from './capabilities/source-text.mjs';

const PLACEHOLDER_ONLY = /^(?:#[^\n]*\n|\s|[-*]\s*)*(?:todo|tbd|coming soon|placeholder|wip|none|n\/a)\b[\s.!:-]*$/i;
const COMMAND_HINT = /`[^`\n]{2,120}`|```(?:sh|bash|zsh|shell|console|powershell|pwsh|cmd)?\n[\s\S]*?```/i;
const RUNNABLE_COMMAND = /\b(?:npm|pnpm|yarn|bun|deno|node|npx|python3?|pytest|pip3?|uv|poetry|cargo|go|make|dotnet|mvn|gradle|\.\/gradlew|\.\/mvnw|bundle|rspec|composer|phpunit|ruff|mypy|eslint|tsc|vitest|jest|mocha|playwright)\s+[^\s`]+/i;
const CONSTRAINT_HINT = /\b(?:must|never|do not|don't|avoid|invariant|invariants|constraint|constraints|read-only|strictly|required|requirement|before pushing|before committing|breaking change|compatibility|security|boundary|boundaries|do not modify|keep .* synchronized)\b/i;
const ARCH_HEADING = /^#{1,4}\s+[^\n]*(?:architecture|overview|design|structure|how it works|modules|components|entry ?points?|layout|data flow|project structure|codebase)/im;
const ENV_HEADING_OR_HINT = /(?:^#{1,4}\s+[^\n]*(?:setup|install(?:ation)?|getting started|environment|prerequisites?|requirements?|configuration|local development|quick ?start)|(?:\b(?:node\.?js|python|rust|go|java|ruby|php|docker|postgres(?:ql)?|redis|mysql|sqlite|\.env|environment variable|zero runtime(?: npm)? dependencies|no external dependencies|prerequisites?|requirements?)\b))/im;
const CONVENTION_HINT = /\b(?:convention|conventions|style guide|formatting|lint(?:ing)?|type-?check|naming|code style|coding style|test(?:ing)? convention|es module|semantic versioning|zero-build)\b/i;
const BOUNDARY_HINT = /\b(?:invariant|invariants|constraint|constraints|breaking change|backward compat|compatibility|security|read-only|generated|migration|migrations|schema|public api|contract|boundary|boundaries|ownership|never modify|never run|never clone|version bump|mandatory)\b/i;
const TEST_FILE_PATTERN = /(?:^|\/)(?:tests?|__tests__|spec|specs)\/|(?:^|\/)[^/]+(?:\.(?:test|spec)|_test|_spec)\.[^/.]+$/i;
const TEST_DECL = /\b(?:test|it|describe|suite)\s*\(|\bdef\s+test_\w+\s*\(|\bfunc\s+Test\w+\s*\(|#\s*\[\s*(?:(?:tokio|async_std)::)?test\s*\]|@\s*Test\b|\[\s*(?:Fact|Theory)\s*\]|\bDeno\.test\s*\(/;
const TEST_ASSERT = /\b(?:assert(?:\.\w+|\w*!)?|expect\s*\(|should\b|t\.(?:Error|Errorf|Fatal|Fatalf|Fail|FailNow|Equal|True|False|NotEqual|Throws|Is|DeepEqual|Pass)\b|pytest\.raises|raises\s*\(|assertEquals|assertTrue|assertFalse|assertThat|Assert\.\w+|#\[\s*should_panic\s*\]|rejects\s*\(|throws\s*\(|toThrow|toEqual|toBe|toMatch|toContain|toHaveBeenCalled)/;
const TEST_EDGE_CASE = /\b(?:rejects|throws|toThrow|pytest\.raises|should_panic|invalid|error|fail(?:s|ed|ing|ure)?|empty|missing|boundary|edge|overflow|timeout|unauthori[sz]ed|forbidden|malformed|truncated|corrupt|unsafe|400|401|403|404|413|415|429|500|503)\b/i;
const TEST_SOURCE_IMPORT = /(?:import\s+[\s\S]{1,160}?\s+from\s+['"]\.\.?\/|require\s*\(\s*['"]\.\.?\/|from\s+(?:\.+[a-zA-Z0-9_]*|[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+)\s+import\b|use\s+(?:crate|super)::|import\s+["'][^"']+\/)/;
const ENV_TEMPLATE_FILE = /(?:^|\/)(?:\.env\.(?:example|sample|template|dist)|docker-compose[^/]*\.ya?ml|compose\.ya?ml|Dockerfile(?:\.[^/]+)?|\.devcontainer\/devcontainer\.json)$/i;
const RUNTIME_CONFIG_FILE = /(?:^|\/)(?:\.nvmrc|\.node-version|\.python-version|\.ruby-version|\.tool-versions|mise\.toml|rust-toolchain(?:\.toml)?|global\.json)$/i;
const LINT_CONFIG_FILE = /(?:^|\/)(?:\.editorconfig|eslint\.config\.[^/]+|\.eslintrc(?:\.[^/]+)?|biome\.jsonc?|\.prettierrc(?:\.[^/]+)?|prettier\.config\.[^/]+|tsconfig\.json|ruff\.toml|\.ruff\.toml|\.flake8|\.pylintrc|rustfmt\.toml|clippy\.toml|\.golangci\.ya?ml|\.rubocop\.ya?ml|checkstyle\.xml)$/i;
const GOVERNANCE_FILE = /(?:^|\/)(?:SECURITY\.md|CODEOWNERS|\.github\/CODEOWNERS|\.github\/pull_request_template\.md|CONTRIBUTING\.md|\.github\/CONTRIBUTING\.md)$/i;

function firstMatchLine(text, pattern) {
  const lines = String(text || '').split('\n');
  const idx = lines.findIndex(line => pattern.test(line));
  return idx >= 0 ? idx + 1 : 1;
}

function isSubstantive(file, minChars = 120) {
  const trimmed = String(file?.content || '').trim();
  return trimmed.length >= minChars && !PLACEHOLDER_ONLY.test(trimmed);
}

function uniqueEvidence(items, limit = 4) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    if (!item?.path) continue;
    const key = `${item.path}:${item.line || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

function findVerifiedPaths(text, entrySet, dirSet) {
  const matches = new Set();
  for (const match of String(text || '').matchAll(/`([a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.*-]+)+|[a-zA-Z0-9_.-]+\.(?:mjs|cjs|js|ts|tsx|jsx|py|rs|go|rb|php|java|cs|json|ya?ml|toml|md|sh|css|html))`/g)) {
    const candidate = match[1].replace(/^\.\//, '').replace(/\/\*.*$/, '').replace(/\/$/, '');
    if (!candidate) continue;
    if (entrySet.has(candidate) || dirSet.has(candidate)) matches.add(candidate);
  }
  return [...matches];
}

function parseRootPackage(files) {
  const pkgFile = files.find(f => f.path === 'package.json' && !f.truncated);
  if (!pkgFile) return null;
  try {
    return { file: pkgFile, data: JSON.parse(pkgFile.content) };
  } catch {
    return null;
  }
}

function brokenNpmScripts(text, rootPkg) {
  if (!rootPkg?.data || typeof rootPkg.data !== 'object') return [];
  const scripts = rootPkg.data.scripts && typeof rootPkg.data.scripts === 'object' ? rootPkg.data.scripts : {};
  const missing = [];
  for (const match of String(text || '').matchAll(/\bnpm\s+run\s+([a-zA-Z0-9:._-]+)/g)) {
    const name = match[1];
    if (!Object.hasOwn(scripts, name) && !missing.includes(name)) missing.push(name);
  }
  return missing;
}

function evaluateInstructionQuality(snapshot, report, entrySet, dirSet, rootPkg) {
  const files = snapshot.files || [];
  const entryCheck = report.score.checks.find(c => c.id === 'instruction-entry');
  const instructionFiles = files.filter(f => patterns.instructions.test(f.path) && isSubstantive(f, 80));
  const readmeFiles = files.filter(f => /^readme(?:\.[^/]+)?$/i.test(f.path) && isSubstantive(f, 200));
  const candidates = instructionFiles.length ? instructionFiles : entryCheck?.status === 'pass' ? readmeFiles : [];

  if (!candidates.length) {
    if (entryCheck?.status === 'fail' && snapshot.coverage?.treeComplete) {
      return {
        status: 'fail',
        reason: 'Deterministic fallback scan (AI review did not complete): no substantive operational instruction file was found in the inspected repository.',
        evidence: entryCheck.evidence || [],
      };
    }
    return null;
  }

  const combined = candidates.map(f => f.content).join('\n');
  const primary = candidates[0];
  const hasStructure = candidates.some(f => isSubstantive(f, 200) && (/^#{1,4}\s+/m.test(f.content) || /^\s*[-*]\s+/m.test(f.content)));
  const hasCommands = COMMAND_HINT.test(combined) && RUNNABLE_COMMAND.test(combined);
  const verifiedPaths = findVerifiedPaths(combined, entrySet, dirSet);
  const hasConstraints = CONSTRAINT_HINT.test(combined);
  const missingScripts = brokenNpmScripts(combined, rootPkg);

  const evidence = uniqueEvidence([
    fileEvidence(snapshot, primary.path, firstMatchLine(primary.content, /^#{1,4}\s+|`|\S/)),
    ...(hasCommands ? [fileEvidence(snapshot, primary.path, firstMatchLine(primary.content, RUNNABLE_COMMAND))] : []),
    ...(hasConstraints ? [fileEvidence(snapshot, primary.path, firstMatchLine(primary.content, CONSTRAINT_HINT))] : []),
    ...(candidates[1] ? [fileEvidence(snapshot, candidates[1].path, 1)] : []),
  ]);

  if (missingScripts.length && !hasConstraints && verifiedPaths.length === 0) {
    return {
      status: 'fail',
      reason: `Deterministic fallback scan (AI review did not complete): ${primary.path} references missing npm script(s) (${missingScripts.slice(0, 3).join(', ')}) not defined in package.json.`,
      evidence: uniqueEvidence([...evidence, ...(rootPkg ? [fileEvidence(snapshot, rootPkg.file.path, 1)] : [])]),
    };
  }

  const signals = [hasStructure, hasCommands, verifiedPaths.length > 0, hasConstraints].filter(Boolean).length;
  if (missingScripts.length) {
    return {
      status: 'partial',
      reason: `Deterministic fallback scan (AI review did not complete): found operational guidance in ${primary.path}, but detected referenced npm script(s) missing from package.json (${missingScripts.slice(0, 3).join(', ')}).`,
      evidence: uniqueEvidence([...evidence, ...(rootPkg ? [fileEvidence(snapshot, rootPkg.file.path, 1)] : [])]),
    };
  }

  if (signals >= 3) {
    const parts = [
      hasStructure && 'structured sections',
      hasCommands && 'runnable commands',
      verifiedPaths.length > 0 && `${verifiedPaths.length} verified repository path(s)`,
      hasConstraints && 'explicit rules or constraints',
    ].filter(Boolean);
    return {
      status: 'pass',
      reason: `Deterministic fallback scan (AI review did not complete): ${primary.path} provides ${parts.join(', ')}. Run with a working AI review for deeper semantic accuracy checks.`,
      evidence,
    };
  }

  if (signals >= 1) {
    const missing = [
      !hasCommands && 'runnable commands',
      !verifiedPaths.length && 'verified repository paths',
      !hasConstraints && 'explicit constraints or invariants',
    ].filter(Boolean);
    return {
      status: 'partial',
      reason: `Deterministic fallback scan (AI review did not complete): ${primary.path} contains basic operational guidance, but deterministic checks did not find ${missing.join(' or ')}.`,
      evidence,
    };
  }

  return null;
}

function evaluateContextQuality(snapshot, report, entrySet, dirSet) {
  const files = snapshot.files || [];
  const readmeCheck = report.score.checks.find(c => c.id === 'readme');
  const readmes = files.filter(f => /^readme(?:\.[^/]+)?$/i.test(f.path) && isSubstantive(f, 120));
  const designDocs = files.filter(f => /(?:^|\/)(?:ARCHITECTURE|DESIGN|OVERVIEW)\.md$|^docs\/[^/]+\.md$/i.test(f.path) && isSubstantive(f, 180));
  const instructionDocs = files.filter(f => patterns.instructions.test(f.path) && isSubstantive(f, 180));
  const docs = [...readmes, ...designDocs, ...instructionDocs];

  if (!docs.length) {
    if (readmeCheck?.status === 'fail' && snapshot.coverage?.treeComplete) {
      return {
        status: 'fail',
        reason: 'Deterministic fallback scan (AI review did not complete): no substantive README or architecture documentation was found.',
        evidence: readmeCheck.evidence || [],
      };
    }
    return null;
  }

  const combined = docs.map(f => f.content).join('\n');
  const hasOverview = readmes.some(f => isSubstantive(f, 250)) || designDocs.length > 0;
  const hasArchitecture = designDocs.length > 0 || docs.some(f => ARCH_HEADING.test(f.content));
  const verifiedPaths = findVerifiedPaths(combined, entrySet, dirSet);

  const primary = readmes[0] || designDocs[0] || instructionDocs[0];
  const archDoc = designDocs[0] || docs.find(f => ARCH_HEADING.test(f.content));
  const evidence = uniqueEvidence([
    fileEvidence(snapshot, primary.path, 1),
    ...(archDoc ? [fileEvidence(snapshot, archDoc.path, firstMatchLine(archDoc.content, ARCH_HEADING))] : []),
  ]);

  if (hasOverview && hasArchitecture && verifiedPaths.length > 0) {
    return {
      status: 'pass',
      reason: `Deterministic fallback scan (AI review did not complete): sampled documentation (${primary.path}${archDoc && archDoc.path !== primary.path ? `, ${archDoc.path}` : ''}) covers project overview, architecture/structure, and ${verifiedPaths.length} verified repository path(s).`,
      evidence,
    };
  }

  if (hasOverview || hasArchitecture) {
    return {
      status: 'partial',
      reason: `Deterministic fallback scan (AI review did not complete): ${primary.path} provides project context, but deterministic checks found limited architecture or verified entry-point documentation.`,
      evidence,
    };
  }

  return null;
}

function evaluateEnvironmentGuide(snapshot, report, rootPkg) {
  const files = snapshot.files || [];
  const entries = snapshot.entries || [];
  const runtimeCheck = report.score.checks.find(c => c.id === 'runtime-version');
  const setupCheck = report.score.checks.find(c => c.id === 'setup-command');
  const docFiles = files.filter(f => /(?:^|\/)(?:README|CONTRIBUTING|DEVELOPMENT|SETUP|INSTALL|AGENTS|CLAUDE|CODEX)[^/]*\.md$|^docs\/[^/]+\.md$/i.test(f.path) && isSubstantive(f, 80));
  const envDocs = docFiles.filter(f => ENV_HEADING_OR_HINT.test(f.content));
  const envTemplateEntry = entries.find(e => ENV_TEMPLATE_FILE.test(e.path));
  const runtimeFile = files.find(f => RUNTIME_CONFIG_FILE.test(f.path));
  const depFreeNode = rootPkg?.data && (!rootPkg.data.dependencies || Object.keys(rootPkg.data.dependencies).length === 0);
  const hasRuntimeOrTemplate = Boolean(envTemplateEntry || runtimeFile || runtimeCheck?.status === 'pass' || depFreeNode);
  const hasDocGuidance = envDocs.length > 0;

  const evidence = uniqueEvidence([
    ...(envDocs[0] ? [fileEvidence(snapshot, envDocs[0].path, firstMatchLine(envDocs[0].content, ENV_HEADING_OR_HINT))] : []),
    ...(envTemplateEntry ? [fileEvidence(snapshot, envTemplateEntry.path, 1)] : []),
    ...(runtimeFile ? [fileEvidence(snapshot, runtimeFile.path, 1)] : []),
    ...(depFreeNode ? [fileEvidence(snapshot, rootPkg.file.path, 1)] : []),
    ...(runtimeCheck?.evidence || []),
  ]);

  if (hasDocGuidance && (hasRuntimeOrTemplate || setupCheck?.status === 'pass')) {
    return {
      status: 'pass',
      reason: `Deterministic fallback scan (AI review did not complete): environment or setup prerequisites are documented in ${envDocs[0].path} alongside declarative runtime/environment configuration${depFreeNode ? ' (zero runtime dependencies)' : ''}.`,
      evidence,
    };
  }

  if (hasDocGuidance || hasRuntimeOrTemplate) {
    return {
      status: 'partial',
      reason: hasDocGuidance
        ? `Deterministic fallback scan (AI review did not complete): ${envDocs[0].path} mentions setup/environment details, but no declarative runtime version or environment template was confirmed.`
        : 'Deterministic fallback scan (AI review did not complete): runtime or environment configuration exists, but documented environment and service guidance was not clearly identified.',
      evidence,
    };
  }

  if (snapshot.coverage?.treeComplete && setupCheck?.status === 'fail' && runtimeCheck?.status === 'fail') {
    return {
      status: 'fail',
      reason: 'Deterministic fallback scan (AI review did not complete): neither environment documentation nor runtime/service configuration was found in the inspected files.',
      evidence: uniqueEvidence([...(setupCheck.evidence || []), ...(runtimeCheck.evidence || [])]),
    };
  }

  return null;
}

function evaluateTestQuality(snapshot, report) {
  const files = snapshot.files || [];
  const testFilesCheck = report.score.checks.find(c => c.id === 'test-files');
  const sampledTests = files.filter(f => TEST_FILE_PATTERN.test(f.path) || inlineRustTests(f));

  if (!sampledTests.length) {
    if (testFilesCheck?.status === 'fail' && snapshot.coverage?.treeComplete) {
      return {
        status: 'fail',
        reason: 'Deterministic fallback scan (AI review did not complete): no substantive automated test files with assertions were found.',
        evidence: testFilesCheck.evidence || [],
      };
    }
    return null;
  }

  const substantiveTests = [];
  let caseCount = 0;
  let hasEdgeCases = false;
  let hasSourceImports = false;

  for (const file of sampledTests) {
    const cleaned = sourceText(file.content, file.path);
    const hasDecl = TEST_DECL.test(cleaned);
    const hasAssert = TEST_ASSERT.test(cleaned);
    if (!hasDecl || !hasAssert) continue;
    substantiveTests.push(file);
    const matches = cleaned.match(/\b(?:test|it)\s*\(|\bdef\s+test_\w+\s*\(|\bfunc\s+Test\w+\s*\(|#\s*\[\s*(?:(?:tokio|async_std)::)?test\s*\]|@\s*Test\b|\[\s*(?:Fact|Theory)\s*\]|\bDeno\.test\s*\(/g);
    caseCount += matches ? matches.length : 1;
    if (TEST_EDGE_CASE.test(file.content)) hasEdgeCases = true;
    if (TEST_SOURCE_IMPORT.test(file.content)) hasSourceImports = true;
  }

  if (!substantiveTests.length) {
    if (testFilesCheck?.status === 'fail' && snapshot.coverage?.treeComplete) {
      return {
        status: 'fail',
        reason: 'Deterministic fallback scan (AI review did not complete): sampled test files did not contain verified test declarations with assertions.',
        evidence: uniqueEvidence(sampledTests.slice(0, 3).map(f => fileEvidence(snapshot, f.path, 1))),
      };
    }
    return null;
  }

  const evidence = uniqueEvidence(
    substantiveTests.slice(0, 4).map(f => fileEvidence(snapshot, f.path, firstMatchLine(f.content, TEST_ASSERT))),
  );
  const hasBreadth = substantiveTests.length >= 2 || caseCount >= 5;

  if (hasBreadth && hasEdgeCases && hasSourceImports) {
    return {
      status: 'pass',
      reason: `Deterministic fallback scan (AI review did not complete): ${substantiveTests.length} sampled test file(s) (~${caseCount} test case(s)) import project code and include behavioral assertions covering error or boundary cases. Run with a working AI review for deeper test-relevance analysis.`,
      evidence,
    };
  }

  return {
    status: 'partial',
    reason: `Deterministic fallback scan (AI review did not complete): ${substantiveTests.length} sampled test file(s) (~${caseCount} test case(s)) contain assertions, but deterministic checks found limited ${[!hasBreadth && 'multi-file breadth', !hasSourceImports && 'source-module imports', !hasEdgeCases && 'error/boundary case coverage'].filter(Boolean).join(', ')}.`,
    evidence,
  };
}

function evaluateConventions(snapshot, report) {
  const files = snapshot.files || [];
  const entries = snapshot.entries || [];
  const staticCheck = report.score.checks.find(c => c.id === 'static-checks');
  const lintConfigs = entries.filter(e => LINT_CONFIG_FILE.test(e.path));
  const pyproject = files.find(f => /(?:^|\/)pyproject\.toml$/i.test(f.path) && /\[tool\.(?:ruff|black|mypy|flake8|isort|pylint)/i.test(f.content));
  const enforced = lintConfigs.length > 0 || Boolean(pyproject) || staticCheck?.status === 'pass';
  const conventionDocs = files.filter(f => /(?:^|\/)(?:AGENTS|CLAUDE|CODEX|CONTRIBUTING|README)[^/]*\.md$|^docs\/[^/]+\.md$/i.test(f.path) && CONVENTION_HINT.test(f.content));

  const evidence = uniqueEvidence([
    ...(lintConfigs.slice(0, 2).map(e => fileEvidence(snapshot, e.path, 1))),
    ...(pyproject ? [fileEvidence(snapshot, pyproject.path, firstMatchLine(pyproject.content, /\[tool\./))] : []),
    ...(staticCheck?.status === 'pass' ? staticCheck.evidence || [] : []),
    ...(conventionDocs[0] ? [fileEvidence(snapshot, conventionDocs[0].path, firstMatchLine(conventionDocs[0].content, CONVENTION_HINT))] : []),
  ]);

  if ((enforced && conventionDocs.length > 0) || lintConfigs.length >= 2) {
    return {
      status: 'pass',
      reason: `Deterministic fallback scan (AI review did not complete): coding and testing conventions are supported by ${enforced ? 'enforced configuration/checks' : ''}${enforced && conventionDocs.length ? ' and ' : ''}${conventionDocs.length ? `documentation in ${conventionDocs[0].path}` : ''}.`,
      evidence,
    };
  }

  if (enforced || conventionDocs.length > 0) {
    return {
      status: 'partial',
      reason: enforced
        ? 'Deterministic fallback scan (AI review did not complete): automated lint/format/type configuration is present, though documented team conventions were not clearly found.'
        : `Deterministic fallback scan (AI review did not complete): ${conventionDocs[0].path} documents conventions, but no enforced linter or formatter configuration was confirmed.`,
      evidence,
    };
  }

  if (snapshot.coverage?.treeComplete && staticCheck?.status === 'fail') {
    return {
      status: 'fail',
      reason: 'Deterministic fallback scan (AI review did not complete): neither enforced lint/format configuration nor documented coding conventions were found.',
      evidence: staticCheck.evidence || [],
    };
  }

  return null;
}

function evaluateChangeBoundaries(snapshot, report) {
  const files = snapshot.files || [];
  const entries = snapshot.entries || [];
  const contribCheck = report.score.checks.find(c => c.id === 'contribution-guide');
  const boundaryDocs = files.filter(f => /(?:^|\/)(?:AGENTS|CLAUDE|CODEX|CONTRIBUTING|SECURITY|README)[^/]*\.md$|^docs\/[^/]+\.md$/i.test(f.path) && isSubstantive(f, 120) && BOUNDARY_HINT.test(f.content));
  const governanceEntries = entries.filter(e => GOVERNANCE_FILE.test(e.path));
  const checkScripts = entries.filter(e => /(?:^|\/)scripts\/check\.[^/]+$/i.test(e.path));
  const hasGovernance = governanceEntries.length > 0 || contribCheck?.status === 'pass' || checkScripts.length > 0;

  const evidence = uniqueEvidence([
    ...(boundaryDocs.slice(0, 2).map(f => fileEvidence(snapshot, f.path, firstMatchLine(f.content, BOUNDARY_HINT)))),
    ...(governanceEntries.slice(0, 2).map(e => fileEvidence(snapshot, e.path, 1))),
    ...(checkScripts.slice(0, 1).map(e => fileEvidence(snapshot, e.path, 1))),
  ]);

  if (boundaryDocs.length > 0 && hasGovernance) {
    return {
      status: 'pass',
      reason: `Deterministic fallback scan (AI review did not complete): explicit change constraints or invariants are documented in ${boundaryDocs[0].path} alongside governance or verification controls.`,
      evidence,
    };
  }

  if (boundaryDocs.length > 0 || hasGovernance) {
    return {
      status: 'partial',
      reason: boundaryDocs.length > 0
        ? `Deterministic fallback scan (AI review did not complete): ${boundaryDocs[0].path} mentions change constraints or invariants, without separate governance/ownership files.`
        : 'Deterministic fallback scan (AI review did not complete): contribution or governance files exist, though explicit change-boundary invariants were not clearly identified in sampled docs.',
      evidence,
    };
  }

  if (snapshot.coverage?.treeComplete && contribCheck?.status === 'fail') {
    return {
      status: 'fail',
      reason: 'Deterministic fallback scan (AI review did not complete): no documented change constraints, security boundaries, or contribution workflow files were found.',
      evidence: contribCheck.evidence || [],
    };
  }

  return null;
}

const EVALUATORS = {
  'instruction-quality': evaluateInstructionQuality,
  'context-quality': evaluateContextQuality,
  'environment-guide': evaluateEnvironmentGuide,
  'test-quality': evaluateTestQuality,
  conventions: evaluateConventions,
  'change-boundaries': evaluateChangeBoundaries,
};

export function applyDeterministicFallback(report, snapshot) {
  if (!report?.score?.checks || !snapshot) return { report, assessedIds: [] };
  const entries = snapshot.entries || [];
  const entrySet = new Set(entries.map(e => e.path));
  const dirSet = new Set();
  for (const entry of entries) {
    const parts = String(entry.path || '').split('/');
    for (let i = 1; i < parts.length; i++) dirSet.add(parts.slice(0, i).join('/'));
  }
  const rootPkg = parseRootPackage(snapshot.files || []);
  const assessedIds = [];

  const updatedChecks = report.score.checks.map(check => {
    if (!check.review || check.reviewed || check.status !== 'unknown') return check;
    const evaluator = EVALUATORS[check.id];
    if (!evaluator) return check;
    const result = evaluator(snapshot, report, entrySet, dirSet, rootPkg);
    if (!result) return check;
    assessedIds.push(check.id);
    return {
      ...check,
      status: result.status,
      reason: result.reason,
      evidence: result.evidence || [],
      source: 'Deterministic fallback',
      fallback: true,
      reviewed: false,
    };
  });

  if (!assessedIds.length) return { report, assessedIds: [] };

  const score = summarizeScore(updatedChecks, report.score.riskChecks || []);
  const nextReport = {
    ...report,
    score,
    review: {
      ...report.review,
      fallbackUsed: true,
      fallbackChecks: [...new Set([...(report.review.fallbackChecks || []), ...assessedIds])],
    },
  };
  return { report: nextReport, assessedIds };
}
