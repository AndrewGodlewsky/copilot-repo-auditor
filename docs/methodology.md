# What the audit measures

The score measures preparation for AI-led development across coding agents: enough accessible context, reproducible setup, and trustworthy feedback to make useful, maintainable changes aligned with project intent. GitHub Copilot supplies the qualitative analysis; its compatibility requirements do not define repository readiness. The score is a transparent product rubric, not an empirically calibrated prediction of how often an agent will solve tasks successfully. The weights and four readiness bands are product choices informed by the practices below.

Rubric **0.4.0**, report schema **8**, and plugin **0.13.0** implement the [approved scoring design](scoring-proposal.md). Setup and validation receive 70 points; instructions, context, and change guidance receive 10 each. The [historical evaluation](scoring-evaluation.md) preserves the earlier comparison, and the [implementation evaluation](scoring-implementation-evaluation.md) exercises the shipped scoring code.

## Score calculation

There are 18 fixed checks worth 100 base points. Pass earns full weight; partial earns half; fail and unknown earn zero. Unknown is not a confirmed defect. Keep the denominator at 100 and round once after deductions and limits. Each criterion contributes once. The bands remain 0?24 **Unprepared**, 25?49 **Limited**, 50?74 **Reasonable**, and 75?100 **Strong**.

| Area | Check | Points | Evidence layer |
| --- | --- | ---: | --- |
| Instructions | Discoverable operational guidance | 2 | File inspection; AI fallback if unresolved |
| Instructions | Accurate, scoped, actionable instructions | 8 | Copilot assessment |
| Context | Project overview available | 3 | File inspection; AI fallback if unresolved |
| Context | Useful architecture and domain context | 7 | Copilot assessment |
| Setup | Usable build or dependency manifest | 3 | File inspection; AI fallback if unresolved |
| Setup | Runtime version declared | 5 | File inspection; AI fallback if unresolved |
| Setup | Dependency reproducibility established | 5 | File inspection; AI fallback if unresolved |
| Setup | Supported setup command | 10 | File inspection; AI fallback if unresolved |
| Setup | Environment and service requirements explained | 7 | Copilot assessment |
| Validation | Automated test cases present | 3 | File inspection; AI fallback if unresolved |
| Validation | Supported test command | 10 | File inspection; AI fallback if unresolved |
| Validation | Lint or type-check command available | 5 | File inspection; AI fallback if unresolved |
| Validation | Automated validation configured | 1 | File inspection; AI fallback if unresolved |
| Validation | Relevant validation passes at this commit | 4 | File inspection; AI fallback if unresolved |
| Validation | Meaningful behavioral tests | 17 | Copilot assessment |
| Change guidance | Clear coding and test conventions | 3 | Copilot assessment |
| Change guidance | Important change constraints explained | 6 | Copilot assessment |
| Change guidance | Contribution workflow documented | 1 | File inspection; AI fallback if unresolved |

Structural capabilities total 52 points; six semantic checks total 48. Any unresolved structural capability also receives a cited AI fallback, so review requests contain six to 18 scoring criteria. A resolved file check cannot be overwritten. The implementation recognizes a bounded command grammar and test syntax; no command is executed. Useful README/contribution guidance can establish instruction discovery, and explicit dependency-free configuration can establish reproducibility. Alternative CI configuration can be reviewed, but external CI execution is not collected.

## Harmful practices and readiness limits

The score starts with 100 available base points. Copilot also reviews **nine risk questions**: stale commands, conflicting authoritative guidance, obsolete examples presented as canonical, instructions to edit generated output, verification bypasses, validation that conceals failure, materially wrong authoritative directions, blocked primary setup, and untrustworthy primary validation.

An observed risk needs an actionable directive or mechanism, separate corroborating configuration or contract evidence, a specific scope, and attribution to an allowed scoring check. Mere words such as `skip` or `continue-on-error`, old or long documents, archived examples, justified platform exceptions, and missing optional tools do not qualify.

- Minor harmful guidance has a **5-point severity**; bypasses, concealed failures, and materially wrong directions have **10-point severity**. Severity is not automatically subtracted. Points already lost for that cause are credited first; overlapping causes merge and take the highest severity. Additional deductions total at most **20 points**.
- Example: instruction quality is partially met, losing 4 of its 8 points because of a supported stale directive. Its 5-point severity adds only **1 extra deducted point**. If attribution is unclear, there is no additional deduction.
- The final score has a **49 maximum** only for supported blocked primary setup or primary validation that conceals failure without a trustworthy alternative. Setup requires a deterministically established missing script or unconditional failure. Validation requires corroborated false validation and a failed test-command check.
- A **74 maximum** applies to supported material authoritative misdirection, or confirmed absence of all three behavioral-feedback capabilities: test cases, a test command, and meaningful tests. Unknown checks cannot establish these limits. Only the strictest supported maximum applies.

Formula: **round(min(readiness maximum, max(0, base points ? additional deductions)))**. The overview breakdown and HTML/Markdown exports show base points, offsets, deductions, limits, and final points separately. Expand **Risk review** to see what was observed or still needs evidence. JSON contains all assessments, and Show Logs records the calculation and unresolved questions. A complete AI response can still leave a provisional score when its evidence or attribution is insufficient.

These weights and limits are product policy informed by research, not measured probabilities of successful AI development. Citation checks establish that evidence was supplied; the model's interpretation still needs human judgment.

## Two evidence layers

File inspection records reproducible observations: recognized instruction filenames, sampled documents and manifests, test-like paths, package check scripts, and GitHub Actions results at the same commit. Copilot then reviews a bounded set of excerpts for instruction accuracy, contradictions, test relevance, domain context, setup gaps, and change constraints. Its findings and scoring judgments are labeled **Copilot assessment** and do not rewrite deterministic category observations.

Every AI finding must cite a supplied file and an in-range line, with one to five citations. This verifies citation provenance, not whether the model's interpretation is correct. Owners should inspect the evidence before acting. Unsupported or malformed individual items are excluded while valid findings and assessments in the same response are preserved. Malformed sections cannot discard valid neighboring sections. Unreadable JSON, empty/oversized responses, and invalid root structures use the same single repair allowance as missing assessments; repeated unreadable responses fail explicitly.

Version 0.6.0 adds a separate **62-item detailed checklist**, informed by the [expanded research catalog](readiness-research.md). Each item has a reproducible observation and two quality objectives. Deterministic signal states (`observed`, `not-observed`, `unknown`) are independent of Copilot quality judgments (`strong`, `needs-attention`, `unknown`, `not-applicable`). No checklist item adds points to the existing 18-check scoring rubric. Copilot is instructed to use the detailed evidence when judging the six existing semantic score criteria; weights and arithmetic stay in application code.

The implementation measures recognized paths, sampled matching lines, complete-file bytes/Unicode characters/logical lines, sampled declaration markers, byte-identical complete file groups, and available CI metadata. It does not resolve provider instruction chains/imports, prove glob reach, check all links, infer semantic contradictions mechanically, execute test collection, or infer historical maintenance/flakiness. Those richer catalog observations require additional evidence; the current scanner provides candidates for Copilot review or returns unknown. Three checklist judgments requiring uncollected external evidence—runner-collected count, executed count, and required branch checks—cannot be returned as strong/weak/not-applicable by the model.

Checklist citations may refer to the exact CI run, job, and step subset sent to Copilot, in addition to file excerpts. IDs and indexes are validated; references to omitted records are rejected. Unknown judgments may be uncited. Other checklist judgments require citations. All requested scoring criteria (six to 18), nine risk questions, and all 62 checklist items must receive valid responses before the review is complete. Explicit unknown responses require an explanation of missing evidence; they count as responses without earning points. Omitted items are tracked separately.

One automatic follow-up requests only missing or rejected assessment IDs using the same pinned snapshot, model, account checks, evidence bounds, and citation validation. Rejected criteria receive safe correction details. It cannot overwrite previously validated assessments or add findings. Duplicate criterion IDs are all rejected, so conflicting answers cannot choose their own score. Invalid or failed follow-ups preserve earlier validated results. Remaining gaps leave the review `incomplete`; cancellation and failure are distinct states. An invalid optional finding alone does not trigger another request if all required assessments are valid.

Report schema **8** retains reviewed flags, response counts, missing ID lists, attempt counts, and `review.rejectedItems`. It extends exclusions to whole responses/sections, where an item index does not apply, and includes safe actual-type/count/limit metadata. Exclusions remain visible in the UI, logs, and HTML/Markdown/JSON exports after recovery. Completion requires all requested scoring, 62 checklist, and nine risk responses. Unknown answers count as responses while keeping evidence uncertainty visible. The schema adds baseEarned, deductions with offsets and attribution, riskChecks, limits, ceiling, and ceilingReduction. Old saved HTML is preserved unchanged; History labels rubric versions. The SDK requests structured output, while application validation remains authoritative. See [the failure analysis and recovery rules](ai-review-reliability.md).

Instruction length and test quantity are measurements, not universal quality thresholds. The source research distinguishes agent-specific budgets from authoring suggestions, and both from measured task performance. Test file counts exclude recognized non-code data/docs and common vendor/build paths, but can omit inline tests and unfamiliar conventions. Lexical declaration markers can include examples/comments and cannot count parametrized cases. Identical sampled test files are possible redundancy, not proof that deleting them is safe.

## Ratings

| Rating | Meaning |
| --- | --- |
| Ready | Evidence supports the specific stated criterion. It does not establish overall quality. |
| Needs attention | An observed gap or a clearly labeled AI judgment suggests an improvement. |
| Blocked | A GitHub Actions workflow failed, timed out, requires action, or failed to start at this commit. It is not necessarily a failing test. |
| Unknown | Available evidence does not support a conclusion. Includes unavailable CI, incomplete discovery, and unreviewed instruction quality. |
| Not applicable | A criterion does not appear relevant, such as a build environment when no supported manifest is observed. Owner confirmation is needed. |

The report overview leads with the score and band, followed by blocked findings and improvement recommendations. Category observations stay separate from content judgments in the detailed views. A repository does not earn extra credit for accumulating instructions, agent formats, skills, MCP servers, or test files.

## Sampling and scope

Version 0.12.0 removes the separate checklist screen and detailed checklist sections from HTML/Markdown. The analysis criteria and measurements remain in JSON and in the SDK review. Findings leads with supported changes, with strengths and specific evidence gaps separate; generic static Unknown placeholders are omitted. Score uncertainty remains visible and does not award points.

- GitHub.com repository-root URLs only. Inspect the default branch resolved to a 40-character commit SHA. Private access uses the GitHub CLI's existing authentication for github.com.
- Read up to 100,000 tree entries. GitHub may truncate earlier at its response-size limit. Mark partial trees explicitly and avoid conclusions about missing instruction files from partial trees.
- Standard selects up to 60 text files; Deep up to 180. Each must be at most 128 KiB, with up to 8,000 characters retained. Standard reserves 8 instruction, 3 README, 8 manifest, 4 workflow, 6 context, 12 test, 2 environment-example, 8 source, and 9 additional configuration slots; Deep triples these reservations. Files rotate across folders within each category and unused slots are redistributed. Nested source files and common flat layouts are eligible. Full-file metrics are measured before excerpting; unsupported, unread, and oversized files retain unknown line counts. Stop queued reads on access/rate-limit errors and disclose the partial result.
- Skip symlinks, common build/vendor directories, secret/credential directories, private key extensions, and real `.env` files. Example environment files are eligible. This is **not secret detection**: selected documents or code can contain sensitive text.
- Independently select up to 60 representative collected files for Copilot. Allocate at most 45,000 content characters, up to 8,000 per root instruction file within a 12,000-character priority budget, and up to 5,000 per other file, sharing the remaining budget across files. The complete prompt, including analysis objectives, observations, JSON escaping, and CI metadata, is capped at 98,000 characters. If needed, shorten excerpts further and mark them truncated; metadata that still cannot fit stops AI review with the static report preserved. Audit coverage lists actual inspection and AI excerpt sizes. See [large-repository investigation](large-repository-inspection.md).
- Read up to 30 GitHub Actions runs at the same SHA and keep the latest returned run per workflow. For the first three runs, request the specific attempt's jobs (maximum 20) and up to 50 steps each. Verify each job's SHA/run ID and attempt when supplied. Missing, partial, or unavailable job evidence remains explicit. No job logs or artifact bodies are fetched.
- The SDK receives at most six workflow results, four jobs per supplied workflow, and eight steps per job; labels are shortened to 100 characters. File/CI citation validation uses this exact supplied subset. Durations are nonnegative start-to-completion deltas, not proof that the interval consisted solely of tests. External CI execution, required-check settings, historical flakiness, actual test counts/coverage, and environment execution are outside this version's scope.
- Test candidates use common paths plus inline Rust tests; recognized declarations must contain an assertion or failure check. Package scripts and bounded Make/shell commands are resolved against sampled configuration. Unknown wrappers and unsupported ecosystems receive content review. No language-independent test coverage measurement is implied.
- CI-health scoring requires associated complete validation job/step results; a successful or failed unrelated deployment cannot establish validation health. Independently, a failing workflow can appear as a linked file-inspection finding without changing the CI-health score or triggering a ceiling.
- Vendored and generated paths excluded from collection cannot provide instruction/test readiness credit. Private AI review additionally requires a verified match between the collection account and both Copilot sessions.

## Research basis

Sources consulted December 5, 2026:

- [GitHub: get the best results from Copilot](https://docs.github.com/en/copilot/tutorials/cloud-agent/get-the-best-results): project instructions, build/test validation, and reproducible setup are useful preparation.
- [GitHub: custom instructions](https://docs.github.com/en/copilot/concepts/prompting-and-context/custom-instructions): instruction formats and scope differ by client and feature. AGENTS.md and custom agent definitions are distinct.
- [VS Code: configure AI for your codebase](https://code.visualstudio.com/docs/agents/guides/customize-copilot-guide): use real paths and commands, document non-obvious decisions, remove duplication/conflicts, and add customizations only for a concrete need.
- [Gloaguen et al., Evaluating AGENTS.md, version 3](https://arxiv.org/abs/2602.11988v3): in the evaluated settings, context files did not generally improve task success and increased average inference cost. This motivates avoiding filename counts and verbosity as proxies for quality; it is not proof that all instructions are harmful.
- [Shanto et al., instruction adoption, consistency, and maintenance](https://arxiv.org/abs/2611.02383v2): observational evidence about divergence among instruction formats motivates consistency checks. Structural completeness is not proof of task performance.

## Desktop integration reference

The canvas/session integration follows the public API usage demonstrated by [Copilot Usage Insights](https://github.com/AndrewGodlewsky/copilot-usage-insights/tree/2203811115f5d2092a29f4ea3c8344a7c8c49f2d), including `createCanvas`, `joinSession`, and its isolated Copilot helper pattern. This plugin contains its own collector, rubric, report, and review lifecycle; it does not import the Insights application.

Official references: [plugin format](https://docs.github.com/en/copilot/concepts/customizations/plugins), [plugin and marketplace reference](https://docs.github.com/en/copilot/reference/plugin-and-marketplace-reference), and [desktop canvas extensions](https://docs.github.com/en/copilot/how-tos/github-copilot-app/working-with-canvas-extensions).
