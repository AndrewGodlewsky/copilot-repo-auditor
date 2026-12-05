export function demoExperiment() {
  const table = [{ condition: 'C', bytes: 280, median: 8, scores: [8, 8.5, 7.5], valid: true }, { condition: 'B', bytes: 2100, median: 8.5, scores: [8.5, 8, 9], valid: true }, { condition: 'A', bytes: 12480, median: 9, scores: [9, 8.5, 9.5], valid: true }];
  return { id: 'synthetic-demo', demo: true, state: 'complete', stage: 'complete', repository: { fullName: 'example/fieldnotes', sha: 'demo', private: false },
    registrationHash: 'illustrative-preregistration', pruneRule: 'Keep a larger text condition only if its median exceeds the smaller condition by at least 2 points. Three fresh replicates per condition.',
    registration: { actorModel: 'Illustrative actor', judgeModel: 'Illustrative separate judge', replicates: 3 },
    decision: { selected: 'C', table, reason: 'The larger text sets did not clear the preregistered two-point improvement threshold.' },
    trials: table.flatMap(row => row.scores.map((score, i) => ({ id: `${row.condition}-${i}`, taskId: 'task-1', condition: row.condition, replicate: i + 1, score, valid: true, probes: [{ passed: true }, { passed: true }] }))),
    inventory: [{ path: 'AGENTS.md', kind: 'instructions', bytes: 2680, claims: [{ kind: 'enforceable', claim: 'Reject invalid note IDs before writing to disk.' }] }, { path: '.github/skills/review/SKILL.md', kind: 'skill', bytes: 3500, claims: [{ kind: 'restates-code', claim: 'The formatter determines the import order.' }] }, { path: 'docs/architecture.md', kind: 'document', bytes: 6300, claims: [{ kind: 'judgment', claim: 'Keep local notes usable when sync is unavailable.' }] }],
    exposure: [{ path: 'AGENTS.md', openedIn: ['A-0', 'B-0'], injectedIn: ['A-0', 'A-1', 'A-2', 'B-0', 'B-1', 'B-2', 'C-0', 'C-1', 'C-2'] }, { path: '.github/skills/review/SKILL.md', openedIn: [], injectedIn: [] }, { path: 'docs/architecture.md', openedIn: ['A-1'], injectedIn: [] }],
    taskScorecards: [{ taskId: 'task-1', description: 'Reject malformed note IDs without losing an existing note.', conditions: table.map(r => ({ condition: r.condition, median: r.median })) }],
    deletedText: ['.github/skills/review/SKILL.md', 'docs/architecture.md'], transcripts: [], patch: null,
    limitations: ['Synthetic example only. No model calls or empirical trials produced these numbers.', 'A package-level comparison cannot establish that an individual document helps or hurts.', 'The patch contains enforcement and selected instructions; task implementations are excluded.'],
  };
}
