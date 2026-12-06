# What the audit measures

The score measures preparation for AI-led development across coding agents: enough accessible context, reproducible setup, and trustworthy feedback to make useful, maintainable changes aligned with project intent. GitHub Copilot supplies the qualitative analysis; its compatibility requirements do not define repository readiness. The score is a transparent product rubric, not an empirically calibrated prediction of how often an agent will solve tasks successfully. The weights and four readiness bands are product choices informed by the practices below.

Rubric **0.3.0** retains the 18 checks, their weights, and the four bands from 0.2.0. It sharpens qualitative criteria around product/domain alignment, avoidable discovery and context cost, and applicable production constraints. Static inspection identifies possible friction; it does not measure token savings or prove future model performance. Report schema **4** removes the separate `copilot` category and its format-specific recommendation. Five general development areas remain; provider-specific file support is useful discovery information, not an extra readiness requirement.

## Score calculation

Rubric **0.3.1** updates the four band names and descriptions to express degrees of AI preparation. Weights, arithmetic, thresholds, and exported band IDs remain unchanged; the legacy `non-production` ID now displays **Reasonable**.

Overview shows one rounded total: 0–24 **Unprepared**, 25–49 **Limited**, 50–74 **Reasonable**, and 75–100 **Strong**. These bands describe preparation, not production safety certification.

The December 6 [scoring proposal](scoring-proposal.md) evaluates revised weights, harmful-guidance deductions, and critical readiness limits. It is not part of the live formula below; see its [reproducible scenario results](scoring-evaluation.md) for the current-versus-proposed comparison.

There are 18 fixed checks, worth 100 points in total. A met check earns its weight, partially met earns half, not met earns zero. Unknown also earns zero but remains **not assessed**, and makes the score provisional. Unknown weights are shown beside the score; the denominator is never reduced to inflate a partially assessed repository's result. Sum exact points before rounding once. Each ID can contribute only once.

| Area | Check | Points | Evidence layer |
| --- | --- | ---: | --- |
| Instructions | Discoverable agent instructions | 5 | File inspection |
| Instructions | Accurate, scoped, actionable instructions | 15 | Copilot assessment |
| Context | Project overview available | 5 | File inspection |
| Context | Useful architecture and domain context | 10 | Copilot assessment |
| Setup | Build/dependency manifest present | 3 | File inspection |
| Setup | Runtime version declared | 3 | File inspection |
| Setup | Dependency lockfile present | 4 | File inspection |
| Setup | Setup command documented | 5 | File inspection |
| Setup | Environment/service requirements explained | 5 | Copilot assessment |
| Validation | Project test files present | 3 | File inspection |
| Validation | Discoverable test command | 4 | File inspection |
| Validation | Lint/type-check command available | 3 | File inspection |
| Validation | GitHub Actions workflow configured | 2 | File inspection |
| Validation | Available workflows pass at the commit | 3 | File inspection |
| Validation | Meaningful behavioral tests | 15 | Copilot assessment |
| Change guidance | Clear coding/test conventions | 5 | Copilot assessment |
| Change guidance | Important change constraints explained | 5 | Copilot assessment |
| Change guidance | Contribution workflow documented | 5 | File inspection |

The structural checks account for 45 points; content quality accounts for 55. Presence checks do not establish correct content, and command discovery does not establish execution. Common placeholder npm scripts do not pass command checks. The runtime and command checks use supported manifest fields and command conventions; unfamiliar ecosystems or custom commands may need interpretation of the underlying evidence.

Copilot returns pass/partial/fail/unknown for the six named content checks, with a reason and citations. The application validates IDs, uniqueness, statuses and citation provenance, and owns the weights and arithmetic. Findings are a separate output: adding or repeating findings cannot increase the score. Missing model judgments stay unknown, and invalid responses leave the static score intact.

Rubric 0.3.2 also requests an AI assessment of the existing three-point lint/type-check command criterion when file inspection leaves it unknown. This covers custom command wrappers in incomplete samples. The model must cite the command and what it checks; a dependency, generic command name, or unrelated example is insufficient. A resolved file check cannot be overwritten. Response totals are therefore six or seven scoring criteria, with the same 100-point weights. An insufficient-evidence response counts as answered and earns no points.

The rubric targets software repositories. Documentation-only repositories, workflows without lockfiles, unusual layouts, and CI outside GitHub Actions can be underrepresented by these checks. Do not compare unlike repositories or different rubric versions as if scores were standardized benchmarks. Incomplete discovery and unreviewed content remain visible; low provisional scores must not be read as confirmed poor quality.

## Two evidence layers

File inspection records reproducible observations: recognized instruction filenames, sampled documents and manifests, test-like paths, package check scripts, and GitHub Actions results at the same commit. Copilot then reviews a bounded set of excerpts for instruction accuracy, contradictions, test relevance, domain context, setup gaps, and change constraints. Its findings and scoring judgments are labeled **Copilot assessment** and do not rewrite deterministic category observations.

Every AI finding must cite a supplied file and an in-range line, with one to five citations. This verifies citation provenance, not whether the model's interpretation is correct. Owners should inspect the evidence before acting. Unsupported or malformed individual items are excluded while valid findings and assessments in the same response are preserved. Malformed sections cannot discard valid neighboring sections. Unreadable JSON, empty/oversized responses, and invalid root structures use the same single repair allowance as missing assessments; repeated unreadable responses fail explicitly.

Version 0.6.0 adds a separate **62-item detailed checklist**, informed by the [expanded research catalog](readiness-research.md). Each item has a reproducible observation and two quality objectives. Deterministic signal states (`observed`, `not-observed`, `unknown`) are independent of Copilot quality judgments (`strong`, `needs-attention`, `unknown`, `not-applicable`). No checklist item adds points to the existing 18-check scoring rubric. Copilot is instructed to use the detailed evidence when judging the six existing semantic score criteria; weights and arithmetic stay in application code.

The implementation measures recognized paths, sampled matching lines, complete-file bytes/Unicode characters/logical lines, sampled declaration markers, byte-identical complete file groups, and available CI metadata. It does not resolve provider instruction chains/imports, prove glob reach, check all links, infer semantic contradictions mechanically, execute test collection, or infer historical maintenance/flakiness. Those richer catalog observations require additional evidence; the current scanner provides candidates for Copilot review or returns unknown. Three checklist judgments requiring uncollected external evidence—runner-collected count, executed count, and required branch checks—cannot be returned as strong/weak/not-applicable by the model.

Checklist citations may refer to the exact CI run, job, and step subset sent to Copilot, in addition to file excerpts. IDs and indexes are validated; references to omitted records are rejected. Unknown judgments may be uncited. Other checklist judgments require citations. All requested scoring criteria (six, or seven with the fallback) and all 62 checklist items must receive valid responses before the review is complete. Explicit unknown responses require an explanation of missing evidence; they count as responses without earning points. Omitted items are tracked separately.

One automatic follow-up requests only missing or rejected assessment IDs using the same pinned snapshot, model, account checks, evidence bounds, and citation validation. Rejected criteria receive safe correction details. It cannot overwrite previously validated assessments or add findings. Duplicate criterion IDs are all rejected, so conflicting answers cannot choose their own score. Invalid or failed follow-ups preserve earlier validated results. Remaining gaps leave the review `incomplete`; cancellation and failure are distinct states. An invalid optional finding alone does not trigger another request if all required assessments are valid.

Report schema **7** retains reviewed flags, response counts, missing ID lists, attempt counts, and `review.rejectedItems`. It extends exclusions to whole responses/sections, where an item index does not apply, and includes safe actual-type/count/limit metadata. Exclusions remain visible in the UI, logs, and HTML/Markdown/JSON exports after recovery. Completion requires all requested scoring and 62 checklist responses; scoring weights are unchanged. The SDK requests structured output, while application validation remains authoritative. See [the failure analysis and recovery rules](ai-review-reliability.md).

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
- The SDK receives at most six workflow results, four jobs per supplied workflow, and eight steps per job; labels are shortened to 100 characters. File/CI citation validation uses this exact supplied subset. Durations are nonnegative start-to-completion deltas, not proof that the interval consisted solely of tests. External CI, required-check settings, historical flakiness, actual test counts/coverage, and environment execution are outside this version's scope.
- Tests are identified through common path conventions. npm scripts receive deterministic parsing; other ecosystems receive manifest discovery and optional content review. No language-independent test coverage measurement is implied.
- Validation remains unknown even when workflows succeed: without job/step execution evidence, a successful deployment cannot prove tests ran. Any inspected failing workflow yields a blocked finding linked to its run.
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
