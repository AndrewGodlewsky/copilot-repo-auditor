import { auditSnapshot } from './audit.mjs';
import { prepareReview, applyReview } from './review.mjs';
import { planInspection } from './github.mjs';
export function demoReport() {
  const contents = {
    'README.md': '# Fieldnotes\nA small API for organizing field research notes.\nRequires Node 24.\nRun npm ci, then npm test.\nSee docs/architecture.md for request flow.',
    'AGENTS.md': '# Working in Fieldnotes\nUse npm ci and npm test.\nKeep route handlers small. Put business logic in src/notes.js.\nDo not edit generated files in src/generated.\nDatabase migrations must remain backward compatible.',
    'package.json': '{"engines":{"node":">=24"},"scripts":{"test":"node --test","lint":"eslint src tests"}}',
    'package-lock.json': '{}',
    'docs/architecture.md': '# Architecture\nRoutes validate input, services apply note rules, and adapters persist records.\nTags are case-sensitive identifiers, not display labels.',
    'tests/notes.test.js': "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { createNote } from '../src/notes.js';\ntest('creates a note', () => {\n  const note = createNote({ title: 'Site visit' });\n  assert.equal(note.title, 'Site visit');\n});",
    'CONTRIBUTING.md': '# Contributing\nRun npm run lint and npm test before submitting a change.\nKeep migrations backward compatible.',
    '.github/workflows/checks.yml': 'name: Checks\non: [push, pull_request]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm ci\n      - run: npm test',
  };
  const snapshot = { repository: { fullName: 'example/fieldnotes', url: 'https://github.com/example/fieldnotes', sha: '8f4c21a' + '0'.repeat(33), branch: 'main', private: false, access: 'Synthetic demo' }, capturedAt: '2026-12-05T14:30:00Z', entries: Object.entries(contents).map(([path, content]) => ({ path, type: 'blob', size: content.length })), files: Object.entries(contents).filter(([path]) => !path.endsWith('lock.json')).map(([path, content]) => ({ path, content, truncated: false })), coverage: { treeComplete: true, skipped: [], selected: 7, limit: 40 }, ci: { available: true, runs: [{ name: 'Checks', status: 'completed', conclusion: 'success', url: 'https://github.com/example/fieldnotes/actions/runs/1' }] } };
  const plan = planInspection(snapshot.entries);
  snapshot.coverage = { ...snapshot.coverage, ...plan, selected: plan.selected.length, groups: plan.groups.map(g => ({ ...g, read: g.selected })) };
  const findings = [
    { category: 'validation', status: 'Needs attention', title: 'Cover the failure paths, not just a successful save', detail: 'The sampled test checks a valid title. It does not show how an empty title or a storage failure should behave. Other, unsampled tests may cover these cases.', action: 'Add focused assertions for rejected input and persistence failures, or point agents to the existing tests that cover them.', citations: [{ path: 'tests/notes.test.js', line: 4 }] },
    { category: 'setup', status: 'Needs attention', title: 'Document the local storage setup', detail: 'The README names a runtime and install command, but the sampled setup instructions do not explain how to initialize the persistence layer described in the architecture guide.', action: 'Add the local storage prerequisites, initialization command, and a small example configuration to the README.', citations: [{ path: 'README.md', line: 3 }, { path: 'docs/architecture.md', line: 2 }] },
    { category: 'instructions', status: 'Ready', title: 'Instructions give agents concrete starting points', detail: 'AGENTS.md supplies setup and test commands, names the business-logic module, and protects generated files. The test command agrees with package.json.', action: 'Keep these instructions aligned when scripts or directory boundaries change.', citations: [{ path: 'AGENTS.md', line: 2 }, { path: 'package.json', line: 1 }] },
    { category: 'context', status: 'Ready', title: 'Domain semantics are explained where they matter', detail: 'The architecture guide explains the request path and the case-sensitive meaning of tags, which would be difficult to infer from a directory listing alone.', action: 'Link new domain rules here as the application grows.', citations: [{ path: 'docs/architecture.md', line: 2 }] },
    { category: 'boundaries', status: 'Ready', title: 'Generated code and migrations have clear boundaries', detail: 'The instructions identify generated files and require backward-compatible migrations.', action: 'Link the generator command and migration checks when those workflows change.', citations: [{ path: 'AGENTS.md', line: 4 }] },
  ];
  const scoreChecks = [
    { id: 'instruction-quality', status: 'pass', reason: 'The instructions provide matching setup/test commands, a business-logic entry point, and explicit change constraints.', citations: [{ path: 'AGENTS.md', line: 2 }, { path: 'package.json', line: 1 }] },
    { id: 'context-quality', status: 'pass', reason: 'The project purpose, request flow, and tag semantics are explained.', citations: [{ path: 'README.md', line: 2 }, { path: 'docs/architecture.md', line: 2 }] },
    { id: 'environment-guide', status: 'fail', reason: 'The complete demo setup guide does not describe initialization for the persistence layer named in the architecture.', citations: [{ path: 'README.md', line: 3 }, { path: 'docs/architecture.md', line: 2 }] },
    { id: 'test-quality', status: 'partial', reason: 'A meaningful success assertion is present; failure cases are not demonstrated in the demo test.', citations: [{ path: 'tests/notes.test.js', line: 4 }] },
    { id: 'conventions', status: 'pass', reason: 'The instructions define handler/service responsibilities and the contributor guide names the checks to run.', citations: [{ path: 'AGENTS.md', line: 3 }, { path: 'CONTRIBUTING.md', line: 2 }] },
    { id: 'change-boundaries', status: 'pass', reason: 'Generated files and migration compatibility have explicit constraints.', citations: [{ path: 'AGENTS.md', line: 4 }] },
  ];
  const readinessChecks = [
    { id: 'instruction-entry-points', status: 'strong', reason: 'The demo has a root AGENTS.md with project-specific setup, validation, and change guidance. Actual client discovery remains a separate check.', action: 'Keep the entry point aligned with the clients used by contributors.', citations: [{ path: 'AGENTS.md', line: 1 }] },
    { id: 'instruction-size', status: 'strong', reason: 'The short demo instructions contain actionable commands, a module boundary, and migration constraints. Their usefulness comes from those details, not merely the small line count.', action: 'Keep broadly applicable essentials here and link specialized details as the project grows.', citations: [{ path: 'AGENTS.md', line: 2 }] },
    { id: 'test-assertions', status: 'strong', reason: 'The sampled test checks the title returned from a real createNote call, rather than just confirming a mock was called. Only this test excerpt was inspected.', action: 'Retain this behavior assertion as the implementation changes.', citations: [{ path: 'tests/notes.test.js', line: 5 }] },
    { id: 'test-risk-regressions', status: 'needs-attention', reason: 'The demo test covers a successful save but does not demonstrate invalid-input or storage-failure behavior. Unsampled tests in a real repository could provide this evidence.', action: 'Add or locate focused failure-path tests before duplicating the successful-save test.', citations: [{ path: 'tests/notes.test.js', line: 4 }] },
  ];
  const initial = auditSnapshot(snapshot);
  const demoChecklist = initial.readiness.checks.map(c => readinessChecks.find(item => item.id === c.id) || { id: c.id, status: 'unknown', reason: `This synthetic demo does not supply enough evidence to assess ${c.label.toLowerCase()}.`, action: 'Run a real audit to assess this item against your repository.', citations: [] });
  return { ...applyReview(initial, prepareReview(snapshot), JSON.stringify({ summary: 'A useful starting point for agents: concise instructions, clear module boundaries, and passing checks. Improve the local setup guide and make the test expectations around failure paths explicit.', findings, scoreChecks, readinessChecks: demoChecklist }), 'Illustrative review'), demo: true };
}
