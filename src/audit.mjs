import { patterns, inspectableEntry } from './github.mjs';
import { scoreSnapshot, inlineRustTests, RUBRIC_VERSION } from './score.mjs';
import { inventoryAgentText } from './inventory.mjs';
import { inspectReadiness } from './readiness.mjs';
import { redactSecrets } from './secrets.mjs';
export const CATEGORY_NAMES = { instructions: 'Agent instructions', context: 'Project context', setup: 'Development setup', validation: 'Tests & feedback', boundaries: 'Change guidance' };
export function fileEvidence(snapshot, path, line = 1) {
  return { path, line, url: snapshot.repository.url ? `${snapshot.repository.url}/blob/${snapshot.repository.sha}/${path.split('/').map(encodeURIComponent).join('/')}#L${line}` : '' };
}
export function auditSnapshot(snapshot) {
  const paths = snapshot.entries.filter(inspectableEntry).map(e => e.path);
  const match = pattern => paths.filter(p => pattern.test(p));
  const read = path => snapshot.files.find(f => f.path === path)?.content;
  const complete = snapshot.coverage.treeComplete;
  const findings = [], categories = [];
  function add(category, status, title, detail, action, evidencePaths = [], extraEvidence = []) {
    if (status === 'Unknown') return;
    const finding = { id: `${category}-${findings.length + 1}`, category, status, title, detail, action, source: 'File inspection', evidence: [...evidencePaths.slice(0, 4).map(p => fileEvidence(snapshot, p)), ...extraEvidence] };
    findings.push(finding); return finding;
  }
  function category(id, status, summary) { categories.push({ id, name: CATEGORY_NAMES[id], status, summary }); }
  const score = scoreSnapshot(snapshot);
  const instructions = match(patterns.instructions), knownInstructions = instructions.filter(p => read(p) !== undefined);
  if (!instructions.length && score.checks.find(c => c.id === 'instruction-entry').status === 'pass') {
    category('instructions', 'Unknown', 'Operational guidance is available in project documentation; content quality requires review.');
  } else if (!instructions.length) {
    const status = complete ? 'Needs attention' : 'Unknown';
    category('instructions', status, complete ? 'No recognized agent instruction file was found.' : 'The partial tree cannot establish which instructions exist.');
    add('instructions', status, complete ? 'Give agents the project-specific essentials' : 'Instruction discovery is incomplete', 'Recognized formats include AGENTS.md, Copilot instructions, CLAUDE.md, GEMINI.md, and Cursor rules. A README can still contain useful guidance.', 'Document the verified setup and validation commands, plus conventions that are not obvious from the code.');
  } else {
    category('instructions', 'Unknown', `${instructions.length} instruction file(s) found; content quality requires review.`);
    add('instructions', 'Unknown', 'Review instruction accuracy and scope', `${knownInstructions.length} instruction file(s) sampled. Presence alone does not prove useful or consistent instructions.`, 'Check commands against manifests and CI; remove contradictory or unnecessary rules.', instructions);
  }
  const contexts = match(patterns.context);
  category('context', contexts.length ? 'Unknown' : complete ? 'Needs attention' : 'Unknown', contexts.length ? `${contexts.length} context document(s) found; usefulness is reviewed separately.` : 'No project orientation document was observed.');
  add('context', contexts.length ? 'Unknown' : complete ? 'Needs attention' : 'Unknown', contexts.length ? 'Check the context an agent cannot infer' : 'Explain the project and its entry points', 'Useful context explains domain terms, important decisions, and how to locate representative code.', 'Keep the README current and link deeper documentation where it is needed.', contexts);
  const manifests = match(patterns.manifest), locks = match(patterns.lock);
  const setupStatus = manifests.length ? 'Unknown' : complete ? 'Not applicable' : 'Unknown';
  category('setup', setupStatus, manifests.length ? `${manifests.length} environment/build manifest(s) found; setup was not executed.` : 'No supported build manifest observed; this may be a documentation-only repository.');
  add('setup', setupStatus, manifests.length ? 'Make setup reproducible' : 'Confirm whether a build environment is needed', `${locks.length} recognized dependency lockfile(s) found. No dependencies were installed and no setup commands were run.`, 'Document runtime requirements, setup commands, and required external services or environment variables.', manifests);
  const tests = [...new Set([...match(patterns.tests), ...snapshot.files.filter(f => paths.includes(f.path) && inlineRustTests(f)).map(f => f.path)])], workflows = match(patterns.workflow);
  const packages = snapshot.files.filter(f => /(^|\/)package\.json$/.test(f.path));
  const commands = packages.flatMap(f => { try { return Object.entries(JSON.parse(f.content).scripts || {}).filter(([key]) => /(?:^|[:_-])(?:test|lint|typecheck|check)(?:$|[:_-])/i.test(key)).map(([name, command]) => ({ path: f.path, name, command: String(command) })); } catch { return []; } });
  const ciHealth = score.checks.find(c => c.id === 'ci-health');
  const failures = ciHealth?.status === 'pass' ? [] : snapshot.ci.runs.filter(r => ['failure', 'timed_out', 'action_required', 'startup_failure'].includes(r.conclusion));
  const validationStatus = failures.length ? 'Blocked' : 'Unknown';
  category('validation', validationStatus, failures.length ? 'A GitHub Actions workflow failed at this commit.' : `${tests.length} test-like file(s); ${commands.length} package check command(s). Test quality is not established.`);
  const linkedRuns = failures.length ? failures : snapshot.ci.runs.slice(0, 3);
  add('validation', validationStatus, failures.length ? 'Resolve failing checks before delegating changes' : 'Verify the feedback loop for agent changes', failures.length ? `${failures.map(r => r.name).join(', ')} failed. This is a workflow result, not proof that tests themselves failed.` : `${workflows.length} workflow file(s) observed. ${snapshot.ci.available ? snapshot.ci.runs.length + ' workflow result(s) available at this commit.' : 'CI access unavailable.'} Workflow success alone does not prove tests ran. No tests were executed by this audit.`, failures.length ? 'Inspect the linked workflow logs, fix the failure, and rerun the audit.' : 'Provide a focused test command and meaningful behavioral tests; check that CI runs those same checks.', [...tests.slice(0, 2), ...commands.slice(0, 1).map(c => c.path)], linkedRuns.map(r => ({ path: r.name, url: r.url })));
  const boundaries = paths.filter(p => /(^|\/)(CONTRIBUTING[^/]*|CODEOWNERS|\.editorconfig)$|(^|\/)(eslint|biome|ruff|\.prettier)/i.test(p));
  category('boundaries', 'Unknown', `${boundaries.length} contribution or convention file(s) found; change constraints need content review.`);
  add('boundaries', 'Unknown', 'Make important change boundaries explicit', 'Generated files, migrations, compatibility requirements, and test conventions can require project-specific guidance.', 'Document applicable constraints and link existing formatting/lint checks instead of duplicating their rules.', boundaries);
  const secretHits = snapshot.files.filter(f => paths.includes(f.path)).map(f => ({ path: f.path, ...redactSecrets(f.content) })).filter(item => item.count > 0);
  if (secretHits.length) {
    add('boundaries', 'Needs attention', 'Remove potential hardcoded secrets from tracked files', `High-confidence credential patterns were detected in ${secretHits.length} sampled file(s). Matching values are redacted before AI review and never printed in this report.`, 'Rotate any exposed credentials, remove them from version control, and load secrets from environment variables or a secret manager.', [], secretHits.slice(0, 4).map(hit => fileEvidence(snapshot, hit.path, hit.lines[0] || 1)));
  }
  const limitations = ['Read-only inspection: repository code, setup commands, and tests were not executed.', 'A bounded file sample cannot establish complete test coverage, instruction quality, or future agent success.', 'CI evidence includes GitHub Actions only, at the inspected commit. External CI execution and branch protections are not collected; supplied alternative CI configuration can receive content review.'];
  if (secretHits.length) limitations.push(`Detected secret-like patterns in ${secretHits.length} sampled file(s) were redacted before AI review.`);
  if (!complete) limitations.push('File discovery is partial: GitHub or the tree-size cap omitted entries. Missing files cannot be treated as absent.');
  if (snapshot.coverage.notSelected) limitations.push(`${snapshot.coverage.notSelected} eligible files were outside this inspection sample. A larger repository is not fully assessed by this scan.`);
  if (snapshot.coverage.oversizedFiles) limitations.push(`${snapshot.coverage.oversizedFiles} relevant files exceeded the 128 KiB per-file read limit.`);
  if (snapshot.coverage.stoppedReason) limitations.push(snapshot.coverage.stoppedReason);
  if (snapshot.coverage.skipped.length) limitations.push(`${snapshot.coverage.skipped.length} selected file(s) could not be read.`);
  if (snapshot.files.some(f => f.truncated)) limitations.push('Some file excerpts were truncated; AI findings apply only to the sampled lines.');
  if (!snapshot.ci.available) limitations.push(snapshot.ci.reason || 'CI evidence unavailable.');
  if (snapshot.ci.partial) limitations.push('Only the first 30 matching workflow runs were available; other workflows may be omitted.');
  limitations.push('File and configuration cues are not proof of quality. Test declaration markers are not executed counts; CI step timing is not necessarily test runtime. Historical flakiness, CI test artifacts, and required branch rules were not collected.');
  return { schemaVersion: 8, rubricVersion: RUBRIC_VERSION, score, readiness: inspectReadiness(snapshot), contextInventory: inventoryAgentText(snapshot), repository: snapshot.repository, capturedAt: snapshot.capturedAt, categories, findings, coverage: { ...snapshot.coverage, filesRead: snapshot.files.length, treeEntries: snapshot.entries.length, inspectedFiles: snapshot.files.map(f => ({ path: f.path, chars: f.content.length, truncated: f.truncated })) }, limitations, review: { state: 'not-run' } };
}
