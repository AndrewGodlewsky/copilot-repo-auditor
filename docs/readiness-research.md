# Agent-readiness evidence catalog

Researched **2026-12-05** for the repository auditor's maintainers. This document supplies **62 candidate observations**, each with deterministic evidence and two questions for deeper Copilot SDK review. It supports a detailed checklist alongside the existing weighted rubric; it does not establish new industry-standard scores, mandatory tools, or universal thresholds.

The central product choice is to report **what was observed, what it suggests, and what remains unverified separately**. A file named `AGENTS.md`, a hundred test files, a coverage configuration, and a green workflow are useful observations. Each answers a different question from whether instructions help, tests detect regressions, coverage was measured, or validation actually ran.

## Evidence and interpretation

The collector described in [methodology.md](methodology.md) now reads a bounded Git tree, up to 60 sampled text files, whole-file measurements before excerpting, and recent GitHub Actions runs at the resolved commit, with a bounded job/step sample from specific run attempts. It does not execute repository code. The catalog describes both implemented signals and useful extensions; it must not imply those extensions already exist. Current implementation limits are detailed in the methodology: most content scans locate cues for SDK interpretation rather than fully parsing scopes, imports, links, or semantics. Artifacts, historical trends, effective branch rules, and actual test counts remain uncollected.

| Mark | Evidence needed | What it can establish |
| --- | --- | --- |
| T | Git tree and blob metadata at the audited SHA | Paths, modes, byte sizes, inventory, discovery completeness. |
| S | Static file content | Specific text/configuration within inspected ranges. Full-file metrics require full content, before excerpting. |
| J | Additional GitHub Actions jobs, steps, or logs | What a particular run reports doing, its status, and elapsed time. Step names alone do not establish test counts. |
| A | CI artifacts or machine-readable reports | Reported test cases, coverage, durations, mutation results, with provenance and scope. |
| H | Multiple runs or Git/change history | Trends, repeated outcomes, instruction maintenance, and candidates for historical flakiness. |
| M | Repository/organization settings or other external metadata | Effective required checks, ownership access, permissions, external CI, and agent configuration. |
| R | Explicitly authorized execution in an appropriate environment | Reproduction of setup, collection, checks, and observed behavior. This is outside the present audit. |

Use `observed`, `not observed`, and `unknown` for signals, with applicability and collection completeness recorded independently. `Not observed` in an inspected excerpt is not proof of repository-wide absence. A complete tree can prove that a specific tracked path is absent; it cannot prove that external guidance or CI does not exist. GitHub explicitly exposes a `truncated` tree flag, which must survive into the report. [Git trees API][tree]

The quality questions below are **proposed assessment heuristics**, informed by the linked primary sources. They are not assertions that a vendor requires every item. Flags such as duplicate text, many mocks, long files, retries, or missing optional tooling call for interpretation; they do not automatically fail readiness. Copilot should answer only from supplied evidence, cite the relevant lines/artifacts, and return unknown when the evidence cannot answer the question.

## Instruction length: actual constraints and authoring advice

| Source and scope | Verified statement as of the research date | Scanner treatment |
| --- | --- | --- |
| AGENTS.md open format | Standard Markdown with no required headings. The published format does not define a universal byte, token, or line cutoff. [AGENTS.md][agents] | Record raw measurements. Do not label a product-chosen cutoff an AGENTS.md standard. |
| OpenAI Codex project discovery | `project_doc_max_bytes` defaults to **32 KiB / 32,768 bytes**, cumulatively across selected project instructions from project root to current directory. The limit is configurable. One candidate per directory is selected in override/default/fallback order. [Codex instructions][codex] | Evaluate a modeled root-to-directory chain, not the sum of all instruction files in the repo. Say “exceeds Codex's default project budget” unless effective configuration is known. |
| Anthropic `CLAUDE.md` authoring | Target **under 200 lines per file** is guidance. It is not a general 200-line truncation rule. Imports consume context with their parent. [Claude memory][claude-memory] | A provider-specific advisory, requiring a supported client/profile. Never apply this as a universal AGENTS.md failure. |
| Anthropic actual loading limits | The same page documents skipping `CLAUDE.md` over **4 MiB**; on-demand nested instructions/rules have context/model-dependent character limits: **40,000** for 200K context; **200,000** for 1M context on Opus/Sonnet 4.6, **150,000** on later models. These on-demand limits apply starting with **v2.1.309**. [Claude memory][claude-memory] | Do not evaluate without the relevant version, file-loading scope, and model/context profile. |
| Anthropic auto memory | `MEMORY.md` startup inclusion is limited to **200 lines or 25KB**, whichever comes first. This concerns auto memory, not the CLAUDE.md authoring target. [Claude memory][claude-memory] | Keep memory and repository instructions distinct. Most remote repository scans cannot see this machine-local file. |
| GitHub onboarding example | GitHub's example prompt requests instructions of no more than **two pages**. It is a writing constraint in that example, not a parser limit or a defined line conversion. [Repository instructions][github-instructions] | Do not invent a pages-to-lines conversion. |
| GitHub Copilot code review | The former **4,000-character limit was removed June 12, 2026** for `.github/copilot-instructions.md` and `.github` path instruction files. [GitHub changelog][github-limit-removed] | Do not ship 4,000 as a current cap. Preserve date/surface when discussing historical behavior. |

Measurement proposal: retain blob bytes, decoded Unicode character count, logical lines, nonblank lines, and the actually retained excerpt length. Define line counting explicitly: normalize CRLF/CR to LF; zero bytes means zero lines; a final line terminator does not create an additional logical line. Unicode characters, UTF-8 bytes, UTF-16 code units, and model tokens are different measures. Token estimates need a named tokenizer/model. A 5,000-character excerpt cannot establish the original file's full line count or whether critical rules appear later.

There is no supported universal “good AGENTS.md length” in the sources reviewed. Gloaguen et al. v3 evaluates issue resolution in Python repositories, finds context files often add cost without improving success, and finds no clear dependence of success or cost on file length in its length analysis. This supports evaluating instructions against tasks; it does not prove all guidance is harmful or validate a line threshold. [Evaluating AGENTS.md, v3][agents-study]

Shanto et al. v2 studies 3,387 instruction files from 1,000 repositories. Its cross-format consistency analysis and generation evaluation motivate checking divergence and preserved intent. Its template coverage results measure document structure, not improved downstream coding outcomes. Treat its category recommendations as research proposals, not universal requirements. [Instruction adoption and maintenance, v2][instruction-study]

## Guidance: 10 observations

| ID | Deterministic observation and evidence | Two deeper quality questions | Basis |
| --- | --- | --- | --- |
| 01 | **Instruction discovery.** T/S: recognized paths, nonempty content, format, and supported agent surface. | Does the chosen agent actually load this format? Does the content address this repository's work? | [GitHub support matrix][github-support] |
| 02 | **Instruction size and sampling.** T/S: original bytes, full lines when available, excerpt range, and omitted amount. | Is essential guidance outside the supplied excerpt? Does lengthy content add decisions an agent needs? | [Codex instructions][codex] |
| 03 | **Effective instruction chain.** T/S/M: candidate files by directory, override selection, imports, configured budget if visible. | Which instructions reach this working directory? Could the modeled provider budget omit a critical rule? | [Codex instructions][codex] |
| 04 | **Scope and glob reach.** T/S: directory placement, `applyTo`/`paths` fields, matched tracked paths, overlapping scopes. | Are specialized rules attached to the files they govern? Do broader rules conflict with local exceptions? | [Repository instructions][github-instructions] |
| 05 | **Referenced resources.** T/S: literal local paths, import targets, relative links, missing tracked targets, and cycles. | Can a fresh agent reach the needed resource? Is an external dependency necessary and accessible in the intended environment? | [Claude best practices][claude-practices] |
| 06 | **Duplicate guidance.** S: exact repeated blocks, shared hashes, and candidate near-duplicates with cited ranges. | Is repetition useful across independently loaded scopes? Can one canonical rule prevent future drift? | [VS Code customization guide][vscode-customize] |
| 07 | **Conflicting guidance.** S: multiple values for commands, runtime versions, tool choices, or same-scope rules. | Is the difference an intentional scoped override? Which current repository evidence resolves the conflict? | [Instruction adoption study][instruction-study] |
| 08 | **Actionable instructions.** S: referenced commands, working directories, prerequisites, expected outputs, and checks. | Could a new contributor follow this without guessing? Are named commands and paths consistent with sampled configuration? | [Repository instructions][github-instructions] |
| 09 | **Guidance versus enforcement.** S: prose requirements paired with lint/config/CI/hook references. | Which promises require deterministic enforcement? Does the prose explain non-obvious policy instead of repeating tool defaults? | [Claude best practices][claude-practices] |
| 10 | **Instruction maintenance.** S/H: dated claims, links to removed symbols, edits relative to affected configuration changes. | Is guidance stale in substance, rather than merely old? Did changes preserve project-specific intent across formats? | [Instruction adoption study][instruction-study] |

## Context and navigation: 7 observations

| ID | Deterministic observation and evidence | Two deeper quality questions | Basis |
| --- | --- | --- | --- |
| 11 | **Project purpose.** T/S: README or equivalent, stated users, supported entry points, examples. | Is intended behavior understandable from the available material? Does the description match representative code? | [AGENTS.md][agents] |
| 12 | **Component map.** T/S: workspace/package boundaries, architecture document links, named modules. | Does the map explain interactions that paths alone cannot? Can an agent locate the right place for a change? | [VS Code customization guide][vscode-customize] |
| 13 | **Invariants and rationale.** S: explicit constraints, design decisions, forbidden operations, explanations. | Which non-obvious invariants must a change preserve? Does each constraint have a current rationale or concrete example? | [Claude best practices][claude-practices] |
| 14 | **Domain and public contracts.** T/S: schemas, API specifications, glossary references, public-interface documentation. | Are domain terms used consistently? Are compatibility obligations clear for the relevant consumers? | [Semantic Versioning][semver] |
| 15 | **Representative examples.** T/S: documented example files, fixture helpers, runnable examples, current imports. | Are examples representative of preferred code? Do they demonstrate failure behavior as well as successful use? | [AGENTS.md examples][agents] |
| 16 | **Documentation navigation.** S: relative link resolution, linked setup/test pages, headings, duplicate document bodies. | Is important knowledge reachable from the entry documents? Is navigation more useful than duplicating the same overview everywhere? | [AGENTS.md][agents]; [Evaluating AGENTS.md][agents-study] |
| 17 | **Generated and vendored boundaries.** T/S: generated headers, ignore rules, generator commands, third-party directories. | Is the editable source of generated output identifiable? Are exclusions hiding maintained project code? | [ESLint ignore semantics][eslint-ignore] |

## Setup and reproducibility: 8 observations

| ID | Deterministic observation and evidence | Two deeper quality questions | Basis |
| --- | --- | --- | --- |
| 18 | **Dependency manifests.** T/S: ecosystem manifests, workspaces, dependency categories, script entries. | Are all relevant packages represented? Do apparent missing dependencies instead come from documented platform tooling? | [npm package manifest][npm-package] |
| 19 | **Runtime versions.** S: runtime/version files, manifest constraints, container versions, CI setup versions. | Do local and CI constraints agree? Are supported versions specific enough to reproduce failures? | [npm package manifest][npm-package] |
| 20 | **Package manager selection.** S: manager/version declarations, install commands, matching lockfile families. | Is the intended manager unambiguous? Are multiple lockfiles intentional for independent projects? | [npm package manifest][npm-package] |
| 21 | **Frozen dependency installation.** T/S/J/R: lockfile presence, frozen-install commands, mismatch evidence. | Does automation use the lock consistently? Are required install flags recorded with the project? | [npm ci][npm-ci] |
| 22 | **Bootstrap sequence.** S/J/R: documented install/build/generate order and referenced scripts. | Are preconditions complete for a clean environment? Does observed execution confirm the documented order? | [Repository instructions][github-instructions] |
| 23 | **Environment inputs.** T/S: example configuration names, placeholder keys, validation schema, documented defaults. | Which inputs are required versus optional? Can tests use safe examples without production credentials? | [Copilot task practices][copilot-practices] |
| 24 | **Services and test data.** S/J/R: service/container definitions, ports, health checks, seed and reset scripts. | Can dependencies become ready reproducibly? Can test data be isolated and restored without shared-state assumptions? | [Playwright best practices][playwright-practices] |
| 25 | **Portable development environment.** T/S/J/R: devcontainer/container/bootstrap definitions and OS assumptions. | Does the definition supply the tools the project actually needs? Is there a usable documented alternative when containers are unsuitable? | [Dev containers][devcontainers] |

## Mechanical checks: 7 observations

| ID | Deterministic observation and evidence | Two deeper quality questions | Basis |
| --- | --- | --- | --- |
| 26 | **Build command.** S/J/R: manifest or documented build command, script targets, observed exit status. | Does it build relevant packages and generated prerequisites? Is its successful output useful evidence for this change? | [Copilot task practices][copilot-practices] |
| 27 | **Lint command and configuration.** T/S/J/R: linter config, invocation, parser scope, disabled rules. | Does it check maintained source with the intended rules? Are exceptions narrow and explained? | [ESLint ignore semantics][eslint-ignore] |
| 28 | **Type checking.** T/S/J/R: type-check command, strictness settings, included projects, emitted versus checked builds. | Is the important code within the checking scope? Do overrides weaken the intended guarantees? | [TypeScript strict option][typescript-strict] |
| 29 | **Test runner configuration.** T/S: runner versions, include/exclude patterns, projects, environments, setup files. | Do patterns discover the intended tests? Are framework/version-specific defaults understood? | [Vitest CLI][vitest-cli] |
| 30 | **Formatting consistency.** T/S/J/R: formatter/EditorConfig files, check command, conflicting local overrides. | Can an agent reproduce the expected style? Are formatting rules encoded consistently across tools? | [EditorConfig][editorconfig] |
| 31 | **Exclusion scope.** S: lint/type/test/coverage ignore patterns, glob matches, source paths excluded. | Are exclusions limited to justified generated/vendor or unsupported code? Do supposedly broad checks silently omit critical modules? | [ESLint ignore semantics][eslint-ignore]; [Vitest coverage][vitest-coverage] |
| 32 | **Targeted feedback command.** S/J/R: single-file/test-name/package selectors and nonwatch CI commands. | Can an agent get quick relevant feedback? When must it broaden validation to catch cross-component effects? | [pytest invocation][pytest-usage] |

## Test inventory, feedback, and value: 16 observations

| ID | Deterministic observation and evidence | Two deeper quality questions | Basis |
| --- | --- | --- | --- |
| 33 | **Test-file inventory.** T: test-like paths by package/framework, source/test file totals, excluded paths. | Are important components represented in the observed inventory? Could unconventional naming or external tests explain apparent gaps? | [Google testing overview][google-testing] |
| 34 | **Static test markers.** S: lexical declarations, parameter tables, assertions, test/source byte ratios, sampled-file denominator. | Are apparent counts inflated by generated cases or examples? Do many cases cover distinct behaviors rather than superficial variants? | [Google testing overview][google-testing] |
| 35 | **Runner-discovered cases.** A/R: collection/list output, runner version, filters, projects, parameterization. | Does the collection include the intended suites? Is the number a static approximation or actual runtime collection? | [pytest invocation][pytest-usage]; [Vitest CLI][vitest-cli] |
| 36 | **Executed test outcomes.** A/J/R: passed/failed/skipped/todo/errored cases and exit status for a specific invocation. | Did tests run after successful collection and setup? Does a successful wrapper conceal an empty run or runner error? | [Vitest reporters][vitest-reporters]; [pytest exit codes][pytest-exit] |
| 37 | **Skipped, focused, and pending tests.** S/A: `.only`, skip/xfail/todo markers, reasons, conditional branches, actual skipped outcomes. | Are omissions intentional for the observed environment? Can focused selection or indefinite quarantine hide important regressions? | [pytest flakiness][pytest-flaky] |
| 38 | **Behavioral assertions.** S: sampled test bodies, production imports, assertion targets, unconditional pass markers. | Would the assertion detect an incorrect user-visible result? Is the test merely repeating the implementation or asserting a configured mock response? | [Google unit testing][google-unit] |
| 39 | **Risk and regression coverage.** S/H/A: named critical flows, regression fixtures, linked bug cases, changed-code coverage. | Are high-impact and frequently changed behaviors protected? Does each regression test fail for the bug it claims to prevent? | [Google coverage guidance][google-coverage] |
| 40 | **Boundary and property cases.** S: invalid/empty/limit inputs, property generators, state transitions, error contracts. | Are edge cases chosen from actual domain risks? Do properties assert meaningful invariants across generated inputs? | [Hypothesis introduction][hypothesis]; [Coverage.py branches][coverage-branches] |
| 41 | **Test-double fidelity.** S: mocks/fakes/stubs, real implementation use, contract checks, replaced boundaries. | Does the double preserve the behavior this test relies on? Are expensive dependencies isolated without replacing the subject being tested? | [Google test doubles][google-doubles] |
| 42 | **Isolation and determinism.** S/A/H/R: shared mutable fixtures, clocks/randomness, network access, cleanup, fixed sleeps. | Can tests run independently and in another order? Are timing and external-state dependencies controlled or deliberate? | [Playwright best practices][playwright-practices]; [pytest flakiness][pytest-flaky] |
| 43 | **Brittleness and snapshots.** S/H: private-method assertions, call-order checks, structural selectors, snapshot volume/update commands. | Would an internal refactor break tests while behavior stays correct? Are snapshots small and reviewed enough to explain a regression? | [Google unit testing][google-unit] |
| 44 | **Redundancy and maintenance cost.** S/A/H: identical complete test files, repeated normalized blocks, overlap candidates, expensive repeated setup. | Do repeated tests catch distinct failures or serve different layers? Would consolidation improve value without hiding intent behind complex helpers? | [Google unit testing][google-unit]; [Stryker metrics][mutation] |
| 45 | **Feedback runtime.** J/A/H/R: suite wall time, per-case durations, setup/teardown time, slowest cases, timeout settings. | Which phase delays useful feedback? Is its cost justified by behavior covered and by the project's stated budget? | [pytest output][pytest-output]; [pytest invocation][pytest-usage] |
| 46 | **Retries and flakiness.** S/A/H: retry settings, first-attempt outcomes, retry-pass cases, repeated identical-SHA failures. | Do retries mask unresolved nondeterminism? Is the failure attributable to the test, product, environment, or an unknown cause? | [Playwright retries][playwright-retries]; [Google flakiness study][google-flaky] |
| 47 | **Coverage scope and gaps.** S/A: provider/configuration separately from measured line/branch reports, exclusions, uncovered files. | Does the denominator include relevant unimported source? Are uncovered critical decisions more important than the aggregate percentage? | [Vitest coverage][vitest-coverage]; [Google coverage guidance][google-coverage]; [Coverage.py branches][coverage-branches] |
| 48 | **Mutation evidence.** S/A/R: mutation configuration separately from killed/survived/uncovered/timeout/invalid/ignored results. | Which surviving changes represent plausible missed defects? Are equivalents, exclusions, and weakly exercised code distorting the interpretation? | [Stryker metrics][mutation] |

Counts are descriptive. A test file can contain no executed cases, many parameterized cases, examples, fixtures, or custom DSL declarations. Lexical matches are **candidate declarations**, not “tests passed.” Test/source ratios and duplicate matches have no validated universal good/bad cutoff here. Exact duplicate detection should use complete content or blob identity, not matching truncated prefixes.

Use distinct fields for `testFileCount`, `sampledCandidateDeclarationCount`, `collectedCaseCount`, and `executedCaseOutcomes`; retain the tool, version, command, filters, commit, report, and sample denominator with each. Do not sum repeated retries, operating-system matrix copies, or repeated projects into an invented unique-test count. Vitest 5's `list` defaults to static parsing, whereas earlier collection behavior differs; label the method rather than assuming every listing is runtime discovery. [Vitest CLI][vitest-cli]

Test quality needs behavior, assertions, and evidence of failures detected. Google's testing discussion rejects answering whether a suite is sufficient with one number. Its unit-testing guidance also accepts repetition when it makes a test understandable, so a duplicate-block detector cannot determine that deletion is safe. [Google testing overview][google-testing]; [Google unit testing][google-unit]

For runtime, keep **elapsed wall time**, **sum of case durations**, **setup/teardown**, **queue/install time**, and **retry overhead** distinct. Parallel tests can make summed case time exceed wall time. Pytest's JUnit time includes setup/teardown by default but can be configured to report only call time. A workflow's elapsed time is not the test suite's duration. [pytest output][pytest-output]

## CI and execution evidence: 8 observations

| ID | Deterministic observation and evidence | Two deeper quality questions | Basis |
| --- | --- | --- | --- |
| 49 | **Workflow coverage.** T/S: workflow events, path/branch filters, job conditions, reusable workflow references. | Do relevant changes trigger validation? Are missing runs explained by intentional scope or by a validation gap? | [GitHub workflow syntax][workflow-syntax] |
| 50 | **Commit and attempt alignment.** J: audited SHA versus run/job SHA, attempt, event, conclusion, timestamps. | Does this result describe the exact audited code? Is an earlier failure hidden by showing only the newest attempt? | [GitHub workflow jobs API][workflow-jobs] |
| 51 | **Validation step evidence.** S/J: mapped workflow commands, job/step status, executed versus skipped steps, timing. | Does the step invoke the intended check in the right directory? Does evidence distinguish setup failure from a failing assertion? | [GitHub workflow jobs API][workflow-jobs] |
| 52 | **Report provenance.** A/J: artifact/run IDs, SHA, digest, expiration, parser version, command and report scope. | Can reported metrics be traced to the relevant invocation? Could stale, partial, or untrusted reports misrepresent validation? | [GitHub artifacts API][artifacts] |
| 53 | **Matrix and shard completeness.** S/J/A: configured combinations, expected shards, completed jobs, merged report identities. | Were all intended environments and partitions covered? Are duplicated executions kept distinct from unique cases? | [GitHub workflow syntax][workflow-syntax]; [Vitest reporters][vitest-reporters] |
| 54 | **Failure propagation.** S/J: `continue-on-error`, shell failure masking, nonblocking checks, empty-test behavior. | Can a failed required validation still yield success? Are tolerated failures confined to documented experiments? | [GitHub workflow syntax][workflow-syntax]; [pytest exit codes][pytest-exit] |
| 55 | **Required checks and review settings.** M/J: effective branch/ruleset requirements, bypasses, unique check names. | Are the checks protecting merge actually relevant? Do permissions or ambiguous job names undermine the intended gate? | [Protected branches][protected-branches] |
| 56 | **CI execution boundaries.** S/M: token permissions, action dependency locks/pins, untrusted-input use, privileged events. | Are permissions proportionate to each job? Can untrusted changes reach privileged credentials or execution paths? | [GitHub secure use][secure-use] |

A green run is evidence of that workflow's conclusion. It may be a deployment, a skipped path, a wrapper accepting failures, or a job with no tests. Job/step data improves this conclusion, while counts and detailed behavior still need reports/logs. The jobs API provides SHA, conclusion, timestamps, and step outcomes; artifacts provide a separate route to durable reports. [GitHub workflow jobs API][workflow-jobs]; [GitHub artifacts API][artifacts]

Historical flakiness requires repeated observations under comparable code and environment, not one failure or the presence of retries. A pass after a retry is a useful flaky-outcome signal in Playwright's terminology; it does not identify the root cause. [Playwright retries][playwright-retries]

## Change safety and collaboration: 6 observations

| ID | Deterministic observation and evidence | Two deeper quality questions | Basis |
| --- | --- | --- | --- |
| 57 | **Contribution workflow.** T/S: CONTRIBUTING or equivalent, PR template, validation and review instructions. | Are the steps concrete and consistent with automation? Does the workflow explain what evidence a reviewer needs? | [Copilot task practices][copilot-practices] |
| 58 | **Ownership.** T/S/M: CODEOWNERS syntax, matching paths, documented maintainers, accessible owner metadata. | Do sensitive areas reach responsible reviewers? Are listed owners valid and able to review under effective settings? | [GitHub code owners][codeowners] |
| 59 | **Compatibility and versioning.** S: public API definition, deprecation policy, version files, changelog/release notes. | Are breaking changes identifiable for actual consumers? Does the stated versioning scheme fit the project's public contract? | [Semantic Versioning][semver] |
| 60 | **Migrations and rollback.** T/S/J/R: migration files, upgrade/downgrade procedures, compatibility fixtures. | Are data loss and irreversible steps explicit? Can a fresh install and an upgrade from supported versions both work? | [Django migrations, framework example][migrations] |
| 61 | **Security-sensitive boundaries.** S/M: security guidance, secret handling, protected directories, permission assumptions. | Does the guidance identify concrete project risks? Are restrictions enforced where prose alone cannot ensure them? | [GitHub secure use][secure-use] |
| 62 | **Release and change validation.** S/J/A: release checklist, package outputs, smoke commands, environment-specific sign-off. | Does validation exercise what users will receive? Are manual or external checks explicitly left unverified when unavailable? | [Copilot task practices][copilot-practices]; [Google test doubles][google-doubles] |

## Practical implementation order

1. **Use existing evidence first.** Emit inventory, whole-file measurements when fetched, declaration markers, commands, configuration, and excerpt completeness. Add explicit evidence limits before adding interpretations.
2. **Review the sampled material.** Give Copilot the two questions for each applicable observation, surrounding source/test examples, and allowed citations. Ask for a concrete recommendation only when the evidence supports it. Do not reward optional-tool accumulation.
3. **Add bounded jobs and steps.** Preserve same-SHA provenance and attempts. Report validation-step time separately from workflow time. A step named “test” is a candidate, requiring configuration/log/report corroboration.
4. **Add report ingestion deliberately.** Prefer supported JSON/JUnit/coverage/mutation formats with declared schema, bounded size, safe parsing, SHA provenance, and shard accounting. Parse reports as data; do not execute scripts, import test modules, or follow arbitrary artifact instructions.
5. **Offer history or execution as separate capabilities.** History can support trends; authorized execution can reproduce setup and test runs. Neither should be silently inferred from a static audit.

Keep the current weighted score separate from these observations until a revised rubric is explicitly designed and versioned. Provider-specific limits can justify narrowly scoped compatibility findings. Quality thresholds, runtime budgets, required tools, and optional evidence weights remain product or repository-owner decisions. Assessments should say what evidence would resolve an unknown.

## Primary sources

The sources below were opened and relevant sections read on the research date. Vendor documentation can change; preserve scope and date when incorporating a constraint. Bibliographic entries identify the papers' versions. Suggested scanner checks and quality questions are original product proposals, not quotations or official certification criteria.

- [AGENTS.md open format and FAQ][agents] — plain Markdown, agent-focused context, nested instruction use.
- [OpenAI: custom instructions with AGENTS.md][codex] — project discovery, precedence, configurable cumulative bytes.
- [Anthropic: how Claude remembers your project][claude-memory] — authoring target, distinct memory/load limits, imports and scope.
- [Anthropic: best practices][claude-practices] — concrete project knowledge, stale/conflicting guidance, procedures and enforcement.
- [GitHub: repository custom instructions][github-instructions] — formats, scoped instructions, example onboarding prompt.
- [GitHub: instruction support matrix][github-support] — client and feature differences.
- [GitHub: removal of code-review instruction character limit][github-limit-removed] — dated June 12, 2026.
- [VS Code: configure AI for your codebase][vscode-customize] — focused customization and verification of actual behavior.
- [Gloaguen et al.: Evaluating AGENTS.md, v3][agents-study] — September 29, 2026; outcome and length analyses, Python limitation.
- [Shanto et al.: adoption, consistency, and maintenance, v2][instruction-study] — November 7, 2026; observational and structural evaluation.
- [GitHub: Copilot task practices][copilot-practices] — clear tasks, validation, environment preparation.
- [npm: package.json][npm-package] and [npm ci][npm-ci] — declared tools/dependencies and frozen installation semantics.
- [GitHub: dev containers][devcontainers] — repeatable development environment configuration.
- [ESLint: ignore files][eslint-ignore], [TypeScript: strict][typescript-strict], [EditorConfig][editorconfig] — mechanical configuration semantics.
- [Google: testing overview][google-testing], [unit testing][google-unit], [test doubles][google-doubles] — behavioral value, maintenance, and realism tradeoffs.
- [Google: code coverage best practices][google-coverage] — risk-based interpretation and limits of numeric goals.
- [Google: where flaky tests come from][google-flaky] — empirical observations inside Google; not universal rates or thresholds.
- [pytest: invocation][pytest-usage], [output][pytest-output], [exit codes][pytest-exit], [flakiness][pytest-flaky] — collection, timing, reporting, and outcome semantics.
- [Vitest: CLI][vitest-cli], [reporters][vitest-reporters], [coverage][vitest-coverage] — version-sensitive collection and machine-readable results.
- [Playwright: best practices][playwright-practices], [retries][playwright-retries], [reporters][playwright-reporters] — behavior, independence, retry outcomes, report formats.
- [Coverage.py: branch coverage][coverage-branches] — branch versus statement evidence.
- [Hypothesis: introduction][hypothesis] — generated inputs and properties.
- [Stryker: mutant states and metrics][mutation] — reported states and denominators.
- [GitHub: Git trees][tree], [workflow jobs][workflow-jobs], [artifacts][artifacts] — read-only evidence APIs.
- [GitHub: workflow syntax][workflow-syntax], [protected branches][protected-branches], [secure use][secure-use], [code owners][codeowners] — check execution and enforcement boundaries.
- [Semantic Versioning][semver] and [Django migrations][migrations] — conditional examples of compatibility and migration obligations.

[agents]: https://agents.md/
[codex]: https://learn.chatgpt.com/docs/agent-configuration/agents-md
[claude-memory]: https://code.claude.com/docs/en/memory
[claude-practices]: https://code.claude.com/docs/en/best-practices
[github-instructions]: https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/add-custom-instructions/add-repository-instructions
[github-support]: https://docs.github.com/en/copilot/reference/custom-instructions-support
[github-limit-removed]: https://github.blog/changelog/2026-06-12-copilot-code-review-new-configurations-and-controls/
[vscode-customize]: https://code.visualstudio.com/docs/agents/guides/customize-copilot-guide
[agents-study]: https://arxiv.org/html/2602.11988v3
[instruction-study]: https://arxiv.org/html/2611.02383v2
[copilot-practices]: https://docs.github.com/en/copilot/tutorials/cloud-agent/get-the-best-results
[npm-package]: https://docs.npmjs.com/cli/v11/configuring-npm/package-json/
[npm-ci]: https://docs.npmjs.com/cli/v11/commands/npm-ci/
[devcontainers]: https://docs.github.com/en/codespaces/setting-up-your-project-for-codespaces/adding-a-dev-container-configuration/introduction-to-dev-containers
[eslint-ignore]: https://eslint.org/docs/latest/use/configure/ignore
[typescript-strict]: https://www.typescriptlang.org/tsconfig/strict.html
[editorconfig]: https://editorconfig.org/
[google-testing]: https://abseil.io/resources/swe-book/html/ch11.html
[google-unit]: https://abseil.io/resources/swe-book/html/ch12.html
[google-doubles]: https://abseil.io/resources/swe-book/html/ch13.html
[google-coverage]: https://testing.googleblog.com/2020/08/code-coverage-best-practices.html?hl=no
[google-flaky]: https://testing.googleblog.com/2017/04/where-do-our-flaky-tests-come-from.html
[pytest-usage]: https://docs.pytest.org/en/stable/how-to/usage.html
[pytest-output]: https://docs.pytest.org/en/latest/how-to/output.html?highlight=junit
[pytest-exit]: https://docs.pytest.org/en/stable/reference/exit-codes.html
[pytest-flaky]: https://docs.pytest.org/en/stable/explanation/flaky.html
[vitest-cli]: https://vitest.dev/guide/cli
[vitest-reporters]: https://vitest.dev/guide/reporters
[vitest-coverage]: https://vitest.dev/guide/coverage
[playwright-practices]: https://playwright.dev/docs/best-practices
[playwright-retries]: https://playwright.dev/docs/test-retries
[playwright-reporters]: https://playwright.dev/docs/test-reporters
[coverage-branches]: https://coverage.readthedocs.io/en/latest/branch.html
[hypothesis]: https://hypothesis.readthedocs.io/en/latest/tutorial/introduction.html
[mutation]: https://stryker-mutator.io/docs/mutation-testing-elements/mutant-states-and-metrics/
[tree]: https://docs.github.com/en/rest/git/trees
[workflow-jobs]: https://docs.github.com/en/rest/actions/workflow-jobs
[artifacts]: https://docs.github.com/en/rest/actions/artifacts
[workflow-syntax]: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax
[protected-branches]: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches
[secure-use]: https://docs.github.com/en/actions/reference/security/secure-use
[codeowners]: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners
[semver]: https://semver.org/
[migrations]: https://docs.djangoproject.com/en/5.2/topics/migrations/
