# Proposal: prioritize usable foundations and expose harmful guidance

Evaluated December 6, 2026 against live rubric **0.3.2**, plugin **0.12.0**, commit `04188dd`. Implementation status: approved and shipped in plugin **0.13.0**, rubric **0.4.0**, report schema **8**. The comparison below records the original proposal against 0.3.2; see [current methodology](methodology.md) and [implementation evaluation](scoring-implementation-evaluation.md) for shipped behavior. Read the [primary-source evidence](scoring-evidence.md) and [reproducible evaluation](scoring-evaluation.md).

## Decision recommended

Put **70 of 100 points on setup and validation**, reduce rewards for named documents, and retain meaningful credit for project intent and change constraints. Show confirmed harmful practices as explicit deductions or readiness limitations. Require evidence of active misdirection; ordinary omissions, unsupported conventions, and unknowns do not qualify.

The weights below express product priorities. Research supports usable environments, executable feedback, and accurate task-relevant context, but it does not establish these exact numbers or a calibrated probability of successful AI development. [GitHub guidance](https://docs.github.com/en/copilot/tutorials/cloud-agent/get-the-best-results), [Claude Code guidance](https://code.claude.com/docs/en/best-practices), and the [controlled context studies](scoring-evidence.md#what-the-research-actually-establishes) have different evidence strengths.

| Area | Current | Proposed | What should earn credit |
| --- | ---: | ---: | --- |
| Setup | 20 | **30** | A usable setup path, reproducible runtime/dependencies, and applicable environment requirements |
| Tests and feedback | 30 | **40** | Runnable meaningful checks, useful behavioral assertions, and feedback that exposes failures |
| Agent instructions | 20 | **10** | Discoverable, accurate, scoped operational guidance; equivalent guidance can live outside AGENTS.md |
| Project context | 15 | **10** | Purpose, important behavior and domain constraints, and representative entry points |
| Change guidance | 15 | **10** | Applicable change boundaries and enforced conventions; little credit for contribution ceremony |
| Total | **100** | **100** | |

Specific changes: setup command **5→10**, test command **4→10**, behavioral test quality **15→17**, lint/type-check command **3→5**, important change constraints **5→6**, contribution document **5→1**, and instruction entry point **5→2**. Instructions/content quality falls **15→8**, architecture/domain context **10→7**. The evaluation lists all 18 weights.

## What is wrong with the current distribution

The current additive formula can produce **78 (Strong)** when test files, a test command, and meaningful tests all fail their criteria, provided the other checks pass. It can produce **80** when every setup criterion fails. A contribution file is worth five points, compared with three for static checks and four for a test command. These are arithmetic counterexamples, not claims that a particular live repository received those scores.

Several checks also reward weak evidence. Instruction, manifest, lockfile, test-file, and workflow discovery plus nonempty README/CONTRIBUTING checks account for **27 points**. The scanner's no-op-command counterexample earns all **45 structural points** despite TODO guidance, an empty test body, and scripts that only print a value. Reweighting the same weak signals would increase that to **52**, with the remaining quality points still unassessed. Changing numbers alone would make this defect worse.

Before increasing command weights, require a command to resolve to the relevant tool or wrapper and intended checks. A script called `test`, a green unrelated deployment, or `jobs: {}` must not establish a working validation loop. An unfamiliar command stays unknown until reviewed. Distinguish configuration support from executed success; the read-only audit does not execute commands.

Likewise, reinterpret the lockfile check as dependency reproducibility appropriate to the project, the workflow check as automated validation configuration, and instruction discovery as accessible guidance in a supported location. Do not require unnecessary lockfiles in dependency-free projects, multiple instruction formats, or GitHub Actions in projects with equivalent evidence elsewhere. Those interpretations need implementation and fixtures; the numerical comparison intentionally retains existing statuses to isolate weight effects.

## Harmful practices worth assessing

The important question is whether repository material would lead an agent to do the wrong thing. Human-oriented prose, archived material, and legacy code are not inherently harmful.

| Candidate | Evidence needed before a deduction | Hazard deduction before offsets or ceilings |
| --- | --- | ---: |
| Stale primary setup/test instructions | The active instruction, intended working directory/environment, and corroboration that its target or semantics are obsolete; rule out generated paths and missing prerequisites | 5 |
| Conflicting authoritative guidance | Both applicable directives and the current contract/decision that resolves the conflict; rule out a deliberate migration or scoped exception | 5; 10 if it directs a materially incorrect change |
| Obsolete examples presented as the pattern to copy | A current instruction linking the example as canonical plus evidence that the pattern contradicts the current API or invariants | 5 |
| Instructions to edit generated output as the source of truth | The active directive and generator/source configuration showing that the prescribed edit will be overwritten or bypass the actual source | 5 |
| Primary validation that hides failure or runs no intended checks while claiming success | The invoked command, relevant shell/runner behavior, intended test scope, and sufficient configuration or trusted execution evidence to establish the masking | 10 |
| Advice to bypass primary verification or remove protective tests to obtain success | An actionable directive in ordinary development guidance and its affected validation path; exclude security fixtures, quotations, and justified optional checks | 10 |

Stale-convention experiments found agents making harmful changes in constructed projects, but real stale-command experiments did not find a universal success decline. Documentation/code disagreement can be intentional. Those distinctions are why evidence and scope must accompany a deduction. [Stale conventions study](https://arxiv.org/html/2610.30571v1), [stale-command study](https://arxiv.org/html/2611.09802v1), [architectural-claims study](https://arxiv.org/html/2611.29916v1).

Examples such as `continue-on-error`, `|| true`, `.skip`, `.only`, snapshots, mocks, generated code, or an old date are **review leads**, not automatic penalties. An optional experimental job may legitimately be non-blocking. Hidden text alone does not establish prompt injection. Do not deduct for absent skills/MCP, long documents, too many/few tests, code duplication, or an unmeasured token/runtime cost. See [hazard evidence and controls](scoring-evidence.md#guardrails-for-implementing-deductions).

## One cause, one explained impact

Use two policy severities, **5** for localized verified misdirection and **10** for materially incorrect guidance or deceptive verification. Apply them per cause, not per file or match. They bound the extra hazard deduction before offsets; they do not cap the total loss from failed positive criteria or a stricter readiness ceiling. Repeated copies of the same instruction share one cause. Keep the **additional deduction total at most 20 points**, and never let the score fall below zero.

For each adjudicated cause:

`extra deduction = max(0, severity − positive-check points already lost for that same cause)`

For example, a partial eight-point instruction-quality check already loses four points. A five-point misleading-guidance finding deducts only **one additional point**, for a total impact of five. If the entire eight points are already lost, a five-point hazard adds no further loss. Do not subtract again for each finding or analysis criterion.

Attribution must identify the affected criterion and exact evidence, not assume every failed check belongs to the hazard. If causes overlap, merge/adjudicate them before scoring. If attribution is unclear, keep the finding but apply no additional deduction. Unknown evidence is not an attributed failure. The application owns this arithmetic; the model supplies only a known hazard type, scope, explanation, and citations.

## Prevent critical gaps from being hidden by unrelated points

Reweighting alone still permits **90** for an otherwise complete repository with a proven blocked primary setup path. Proposed ceilings address this separately:

- **Maximum 49 (Limited):** reliable evidence establishes that the required setup cannot complete in its declared environment, or the primary verification path conceals failure and no trustworthy alternative exists.
- **Maximum 74 (Reasonable):** no credible automated behavioral feedback is available, or authoritative guidance demonstrably directs materially incorrect changes against the current contract.

Apply only the strictest applicable ceiling after deductions. Display it separately, for example: “86 before readiness limit; capped at 49 because primary validation reports success despite failure.” Do not add multiple ceiling reductions. An unrelated failed deployment, absent CI access, unfamiliar language, or missing excerpt does not establish a blocker. Unknown points remain provisional rather than being converted into hazards.

These are conservative product policies requiring owner review. The existing collector does not fetch full logs/test artifacts or execute code. Many blocker claims therefore cannot be established today; in those cases it must explain missing evidence without imposing a ceiling. A supported wrong directive can be reported without claiming that an agent actually followed it.

## Evaluation and implementation boundary

Run `node scripts/evaluate-scoring.mjs --write` to reproduce **16 scenarios**, sensitivity to each of the **18 checks**, duplicate/overlapping hazard handling, bounds, and the actual scanner counterexample. The evaluation imports the current scorer and asserts its version. It writes a Markdown result, not a production setting.

The basics-only scenario rises **50→70**, documentation/guidance without setup or validation falls **50→30**, and missing all test criteria falls **78→70**. Confirmed blockers and material misdirection are limited by the proposed ceilings. Negative controls—long useful documentation, justified skips, and unconfirmed suspicions—receive no hazard penalty. These are designed policy checks, not a held-out benchmark proving improved agent performance.

Implementation should first strengthen capability evidence and add fixtures for supported ecosystems, no-op commands, optional jobs, generated paths, migrations, and equivalent documentation/CI. Then expose validated hazard types to the SDK with strict evidence checks, one bounded follow-up, and fail-safe preservation of existing assessments. The score breakdown, HTML/Markdown/JSON, logs, and history must show base points, each attributed deduction, and any ceiling. Introduce a new rubric version; keep old saved scores unchanged and label comparisons across versions.

A later effectiveness evaluation should compare real tasks with a suspected harmful instruction present, corrected, and removed, holding the code/task/model/harness constant. Use independently graded behavior, regression tests, actual validation outcomes, and intervention/cost measurements. This investigation ran neither target-repository code nor paid Copilot trials; it evaluates score policy and static evidence only.
