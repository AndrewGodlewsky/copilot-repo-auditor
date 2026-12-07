# Release notes

These notes record versions published to the marketplace's `main` branch. The installed plugin displays the same summaries in its **Release history** popup. Version numbers do not imply a separate GitHub Release or tag.

## 0.15.1 — 2026-12-06

Removed the hover and focus underline beneath the spinning Refresh icon, added a prominent top update banner and version indicator when a newer plugin version is installed or available, and hardened marketplace/version matching in the Refresh updater.

Wrapped the Refresh button label separately from the rotating `↻` icon so hover and focus underlines only style the label text and never appear beneath the spinning circle. The plugin updater now resolves the installed plugin's actual marketplace slug, triggers installation whenever `latestVersion` differs from `installedVersion`, detects already-installed updates on startup, and surfaces a visible top banner plus footer version badge (`vX.Y.Z ready`) whenever a new Copilot session is needed to activate an installed update.

## 0.15.0 — 2026-12-06

Added an automatic deterministic document-scan fallback for qualitative score checks when AI review does not complete, updated unreviewed check labels to distinguish incomplete AI reviews from repository failures, and styled unreviewed AI-incomplete score breakdown statuses in red.

When Copilot AI review is requested by default and fails or returns incomplete answers, a non-AI deterministic fallback (`src/fallback-review.mjs`) now inspects sampled documentation, manifests, configurations, and tests for the six qualitative checks (`instruction-quality`, `context-quality`, `environment-guide`, `test-quality`, `conventions`, and `change-boundaries`), attaching verified file-and-line citations and clearly labeling them as `Deterministic fallback` while preserving any already-validated AI answers. Remaining checks that neither AI nor deterministic fallback could establish now display `Not reviewed — AI did not complete` (or `Not reviewed — AI answer missing`) in red under the Score breakdown, with clear explanations that they are not confirmed repository failures.

## 0.14.0 — 2026-12-06

Hardened AI review schemas and fallback for Claude and OpenAI structured outputs, added GraphQL blob batching, secret redaction, branch/GHES/local Git targeting, SARIF CLI export, interactive History comparison, Copilot remediation prompts, and WCAG 2.1 AA accessibility improvements.

Simplified the structured-output JSON schema to omit unrequested sections, eliminate unsupported `maxItems` constraints, and collapse overlapping CI citation unions into a compact disjoint two-branch union, with plain-JSON fallback for `output_config.format.schema` and compiled-grammar limits. Fixed lockfile, matrix CI, monorepo, and comment-stripping accuracy bugs; decoupled the 62-item readiness checklist from default reviews; added line-numbered tiered evidence budgeting, helper session reuse, secret redaction, randomized prompt boundaries, and isolated helper temp/cache directories. Upgraded `scripts/audit.mjs` with SARIF 2.1.0 and CI gating flags, expanded polyglot ecosystem and AI instruction detection, added interactive History report reload and comparison, added Copilot chat remediation tools, removed retired experiment code, shrank the plugin icon, modularized server/panel code, and added Playwright UI E2E checks in CI.

## 0.13.1 — 2026-12-06

Fixed private-repository AI review rejecting the same GitHub account because the SDK reports an HTTPS host URL and collection records a hostname. Added precise, privacy-preserving identity diagnostics and clearer recovery guidance while retaining account-mismatch protection.

The same-account check now treats github.com and https://github.com as the same origin, including case, a trailing slash, and the default HTTPS port. Paths, credentials, queries, fragments, insecure schemes, and different hosts remain unacceptable or distinct. Organization ownership is not compared to the signed-in username. Logs distinguish missing identities, differing accounts/hosts, and identity changes during collection. No weights, scores, or saved reports are migrated.

## 0.13.0 — 2026-12-06

Rebalanced readiness toward usable setup and validation, strengthened file and CI evidence checks, and added corroborated harmful-guidance deductions with critical readiness limits. Reports explain the arithmetic and uncertainty; History labels rubric versions without changing saved reports.

Rubric 0.4.0 allocates 30 points to setup and 40 to validation, with 10 each for instructions, context, and change guidance. Nine cited risk questions support fixed 5/10 severity allowances, at most 20 additional deducted points, and evidence-qualified 49/74 readiness ceilings. Existing losses offset deductions for the same cause; overlapping causes merge. Unknown risk never creates a deduction or cap. Unsupported structural checks receive a cited AI fallback. Report schema 8 records the calculation and risk assessments; saved HTML is never rescored.

## 0.12.0 — 2026-12-06

Simplified Findings into recommended changes, strengths, and evidence gaps; removed the checklist screen. Added Audit coverage, Standard and Deep inspection, broader sampling across packages, and explicit file and AI excerpt limits.

Standard inspects up to 60 files; Deep inspects up to 180. Unused category slots are filled and files rotate across folders, including nested source code. AI independently selects up to 60 excerpts within its existing context budget. Queued reads stop after access or rate-limit errors, and partial coverage remains visible. The 62 analysis criteria remain in JSON; HTML and Markdown focus on the score, findings, and evidence coverage. Saved historical HTML is unchanged.

## 0.11.1 — 2026-12-06

Distinguished recovered AI answers from unresolved exclusions, added a cited AI fallback for an unresolved lint/type-check command, and prioritized root instruction evidence. Reports and logs now explain remaining unassessed points.

Historical validation warnings remain available after recovery. Scoring response totals include the optional fallback; the 100-point rubric and citation checks remain intact. Root instructions can receive up to 8,000 characters per file within a 12,000-character reserved budget and the existing 45,000-character content cap. Added regression coverage for recovered checklist answers, custom wrapper commands, source attribution, follow-up completion, and exported reports.

## 0.11.0 — 2026-12-06

Rebuilt History as a full-width screen with scan and repository totals, repository search, review-status filters, date and score sorting, and detailed scan cards. Back to audit preserves the current report, and Refresh retains the History view and filters while audits continue in the background.

Each card includes its score, readiness band, scan date, commit, review status, and saved HTML download. Search and review filters can be combined; no-match and load-error states give recovery actions. Removing a saved report still requires explicit confirmation. README screenshots show the History screen on desktop and mobile.

## 0.10.5 — 2026-12-06

Added a prominent History button beside the repository field and clarified that audits save automatically. Removed the repeated introduction, tucked review and model controls into compact Audit options, and removed the context-experiment interface, launch routes, and settings.

The options summary shows the current review mode and selected model. Refresh preserves the disclosure and per-run choices. Existing saved reports remain available from either History button; old experiment preferences are discarded on load while audit preferences are preserved. The experiment engine remains only as a developer test harness. Updated README guidance and screenshots reflect the smaller interface and automatic local history.

## 0.10.4 — 2026-12-06

Moved report navigation to top buttons and made report cards full width. Overview now includes the score breakdown directly below the score card, without the extra summary or area navigation. Readiness labels are now Unprepared, Limited, Reasonable, and Strong.

Saved Score breakdown view preferences open Overview. The score explanation link jumps to the breakdown on the same page. New exports use the shorter labels, and the HTML report follows the same score-before-recommendations order. Previously saved HTML reports remain unchanged. Updated README screenshots show the new layout.

## 0.10.3 — 2026-12-06

Changed the header to a blue palette in light and dark mode while keeping the checkmarks green. A glowing connector pulse alternates through Guide, Build, and Verify every six seconds, with quiet gaps and support for reduced motion.

The pulse is decorative and follows the existing connector geometry into the checkmark; audit activity remains in the progress panel. Updated README screenshots show the new palette and a pulse in motion.

## 0.10.2 — 2026-12-06

Removed demo launch buttons and added an animated Refresh icon without the pointer focus outline. Refresh now checks and installs Repository Auditor updates through Copilot when idle, preserves your place, and distinguishes installed updates from the version running in the current session.

Active audits defer installation; repeated refresh clicks share an update request. A verified newer installation prompts a new Copilot session for activation, and failures include update diagnostics. Keyboard focus uses an underline, reduced motion is respected, and longer status messages no longer shift the footer on narrow screens. Users on 0.10.1 or earlier need one update through Copilot Customize to obtain this behavior.

## 0.10.1 — 2026-12-06

AI response validation now preserves valid assessments across malformed or excessive sections. Added SDK structured output, one bounded repair attempt for unreadable responses, and precise section type/count diagnostics without weakening evidence requirements.

The reported findings-structure failure happened after successful model generation. Optional findings and summary problems no longer discard valid scoring or checklist answers; malformed required sections receive the existing targeted follow-up. Explicit unsupported-format errors can fall back to prompted JSON once within the generation deadline. Reports preserve exclusions, and logs distinguish type errors from excess entries. See [the failure analysis](docs/ai-review-reliability.md) for confirmed evidence, recovery limits, and verification.

## 0.10.0 — 2026-12-06

Added local audit history with repository names, scores, scan dates, and saved HTML downloads. Standalone HTML reports open offline and include the full findings, score breakdown, checklist, and limitations. Repeat scans and partial AI reviews remain distinct; saved entries can be removed explicitly.

History persists beside plugin preferences across canvas sessions and updates. Each scan publishes its summary and complete HTML together; saved HTML does not depend on later renderer versions. A storage failure keeps the current report available, displays a warning, and records a diagnostic. Demo reports and separate experiments are excluded. Older closed sessions cannot be recovered. The History dialog and HTML report support narrow screens, and the HTML needs no scripts or remote assets.

## 0.9.3 — 2026-12-06

Refresh now reloads the plugin page and reconnects while keeping your report tab, expanded sections, form choices, and position. A footer confirmation and page-load log make the reload visible; active audits continue without starting another run.

The selected category, nested checklist details, experiment controls, repository URL, and per-run model choices survive the footer refresh. View restoration happens before model discovery finishes. Refresh reloads the installed page and fetches current session state, saved preferences, and model availability; it does not install updates or restart the backend. Close and reopen the plugin after installing an update.

## 0.9.2 — 2026-12-06

Invalid AI findings no longer discard valid findings and assessments in the same response. Rejected scoring and checklist items receive a targeted follow-up; reports, exports, and logs disclose excluded output while keeping citation requirements strict.

Fixes the reported `REVIEW_FINDING` failure on the twelfth finding's citation list. The prompt now states the existing five-citation limit explicitly. Duplicate criterion IDs are all rejected; previously validated answers cannot be overwritten by a follow-up. Invalid optional findings do not trigger another model call when required assessments are complete. Report schema 6 adds cumulative rejection history. Malformed JSON and invalid top-level structures still fail the response.

## 0.9.1 — 2026-12-06

Expanded AI review logs with SDK operation timings, model and attempt metadata, response sizes, exact validation sections and rejected fields, and redacted provider errors. The log viewer now displays all exported diagnostic details.

SDK generation errors and response-validation errors are distinguishable. Both the original failure and any later cleanup failure remain in the timeline. The final audit entry records whether AI review completed, failed, or remained incomplete. Retry policy, scoring, and evidence sent to the model are unchanged. This release adds the diagnostics needed to investigate reported failures; it does not claim to fix their still-unidentified cause.

## 0.9.0 — 2026-12-05

Added a distinct checkmark header, saved light/dark/system themes, and an animated activity panel with real audit stages and elapsed time. Initial findings remain usable during AI review; reduced motion and interrupted connections are handled explicitly.

The elapsed timer survives page refreshes within the same canvas session. The animation indicates an active request, not a percentage complete or a stream of model reasoning. Themes apply to reports, experiments, and dialogs; the header toggle saves an explicit light or dark choice, and Settings can restore system appearance.

## 0.8.0 — 2026-12-05

AI reviews now verify every requested assessment, retry omitted items once, and preserve validated results. Reports distinguish pending, missing, and insufficient-evidence assessments and show response counts.

The automatic follow-up uses the same pinned snapshot and selected model, requests only missing IDs, and may use additional AI credits. All six scoring responses and 62 checklist responses are required for a complete review. Explicit insufficient-evidence answers remain valid without earning points. Report schema 5 adds assessment provenance and completion metadata; scoring weights are unchanged.

## 0.7.2 — 2026-12-05

Renamed the four readiness bands around AI preparation and clarified why initial file findings appear while Copilot review is still running.

Rubric 0.3.1 changes labels and descriptions only; weights, thresholds, and band IDs are preserved. A prominent progress notice identifies preliminary results. The README and How It Works guide explain both stages and provisional scoring.

## 0.7.1 — 2026-12-05

Adopted the teal open-circle checkmark for the plugin icon and report header, with refreshed README screenshots.

## 0.7.0 — 2026-12-05

Clarified AI development readiness across coding agents. Removed the separate Copilot-format readiness category and focused qualitative review on project alignment, avoidable context cost, trustworthy feedback, and applicable production expectations.

Report schema 4 drops the `copilot` category. Rubric 0.3.0 retains the existing weights and bands, with updated qualitative criteria.

## 0.6.0 — 2026-12-05

Added a researched 62-item readiness checklist with separate file signals and cited Copilot assessments. Reports now include whole-file instruction measurements, honest test inventory metrics, CI job and step evidence, and expanded exports.

## 0.5.1 — 2026-12-05

Centered the bottom toolbar, including wrapped controls on narrow screens.

## 0.5.0 — 2026-12-05

A new bottom toolbar brings settings, release notes, refresh, diagnostic logs, feedback, and a plain-language guide together. Customize text size, the starting report view, expanded findings, and motion.

## 0.4.0 — 2026-12-05

Saved plugin settings for the default Copilot model, AI review, independent judge model, and local Docker image. Preferences persist across canvas sessions.

## 0.3.0 — 2026-12-05

Isolated context experiments compare full, domain-only, and minimal instructions through fresh trials, blinded judging, executable checks, and a validated proposed patch.

## 0.2.1 — 2026-12-05

Added an inventory of agent-facing text with byte sizes and inspection status, and preserved the full context-audit prompt for experiments.

## 0.2.0 — 2026-12-05

Initial working plugin: a 0–100 agent-readiness score, weighted checks, optional Copilot review, evidence-linked findings, and Markdown and JSON exports.
