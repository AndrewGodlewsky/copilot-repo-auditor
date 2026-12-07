# Repository Auditor for AI development

<img src="assets/repo-auditor.png" width="64" height="64" alt="Repository Auditor: a teal checkmark in an open circle">

Give Repository Auditor a GitHub repository URL and get an **AI development readiness score from 0 to 100**. The central question is: **can an AI developer understand the intended outcome, make a maintainable change that fits the project, and verify it without unnecessary guessing, discovery, or retries?**

The audit assesses the repository's preparation for development by AI across coding agents. It looks for accessible product and domain context, accurate instructions, reproducible setup, meaningful validation, and explicit constraints for production work. Useful context should help agents build the right thing; executable checks should expose mistakes before they reach users. The goal is better aligned changes with less avoidable effort as AI takes on more development work.

The plugin opens inside **GitHub Copilot desktop**, and the **Copilot SDK supplies its AI analysis**. Copilot compatibility is not the readiness standard. The audit combines repeatable file and CI checks with an optional qualitative review, and reads public repositories and private repositories your GitHub account can access. **The ordinary readiness audit never executes repository code.**

## What you get

- Five areas: agent instructions, project context, development setup, tests and feedback, and change guidance.
- A full-width Overview with one **0–100 score**, a readiness band, and recommended next steps. Top buttons switch between Overview, Findings, and Audit coverage.
- A **Score breakdown** directly below the overview score card, showing 18 weighted checks, earned points, explanations, and evidence.
- Prioritized improvements, explanations, and source links pinned to the inspected commit.
- Clearly labeled Copilot judgments alongside file observations. Having `AGENTS.md` is not treated as proof of good instructions.
- **Audit coverage** showing the sample by evidence type, every inspected file, its inspection and AI excerpt sizes, unreadable files, and incomplete trees. **Standard** inspects up to 60 files; **Deep** up to 180.
- An exported inventory of discovered agent-facing Markdown, instruction/rule files, and skills, with Git byte sizes and inspection status. Inventory presence is not evidence that an agent opened or used a file.
- Downloadable standalone HTML, Markdown, and JSON reports, with findings, score breakdown, and coverage. JSON also preserves the detailed analysis criteria and measurements.
- A full-width **History** screen with saved-scan totals, repository search, review-status filters, date/score sorting, and scan cards with HTML downloads. Repeated scans are kept separately and survive closing the plugin.
- A bottom toolbar with saved settings, audit history, release notes, diagnostic logs, GitHub feedback, and a **How It Works** guide.
- A blue header with green checkmarks and a glowing pulse along the Guide, Build, and Verify connectors. Saved light, dark, or system appearance, adjustable text size, report views, finding details, motion, and model defaults.
- An animated activity panel with the actual stage and elapsed time while inspection or AI review runs.
- A researched set of 62 analysis criteria behind the AI review. Findings leads with recommended changes; strengths and questions needing more evidence are available separately.
- Instruction byte/character/line measurements, test-file and declaration-marker counts, duplicate sample detection, and available CI job/step timings, with unverified outcomes explicitly marked.

## Screenshots

These are actual captures of the implemented report UI in headless Brave. They use the bundled **synthetic demo** or progress/history test fixtures, including illustrative Copilot findings; they are not claimed results for a real repository. The standalone preview uses the same HTML, CSS, JavaScript, and report server as the desktop canvas. Copilot's surrounding desktop chrome is not shown.

### Audit overview

![Full-width audit overview with top navigation, a readiness score, four bands, and the score breakdown below](docs/images/audit-overview.png)

<details>
<summary>Dark appearance and active AI review</summary>

![Dark appearance with the checkmark header and complete demo report](docs/images/audit-dark.png)

![Blue header with a glowing connector leading into the green checkmark](docs/images/header-signal.png)

The decorative header pulse follows Guide, then Build, then Verify, starting one route every six seconds. This still captures a pulse midway along its route. It does not indicate audit progress; the activity panel below does. Reduced-motion settings disable the pulses.

![Active AI review showing the current stage, elapsed time, and preliminary report](docs/images/audit-progress.png)

The progress capture uses a delayed model test fixture for `example/progress`. It shows the real progress UI while a request is pending; it is not a live Copilot run.

</details>

<details>
<summary>Score breakdown: every check, weight, and explanation</summary>

![Weighted agent-readiness checks with earned points, assessment status, and source evidence](docs/images/audit-score.png)

</details>

### Findings and source evidence

![Full-width findings showing file observations separately from Copilot assessments, next steps, and source evidence](docs/images/audit-findings.png)

<details>
<summary>Narrow layout</summary>

![Repository audit report at a 390-pixel viewport](docs/images/audit-mobile.png)

</details>

<details>
<summary>Audit coverage: inspected files and AI excerpts</summary>

![Audit coverage showing the sampling breakdown, limits, and per-file inspection and AI excerpts](docs/images/audit-coverage.png)

File inspection and AI context have separate budgets. This screen makes that distinction visible; it does not claim a whole-repository review.

</details>

## Install in Copilot desktop

### Prerequisites

- GitHub Copilot desktop with canvas extension support and a signed-in Copilot account. AI review requires the current desktop SDK with `RuntimeConnection.forSpawnedStdio`; older runtimes fail with the file report preserved.
- For private repositories, [GitHub CLI](https://cli.github.com/) installed on the desktop process's `PATH` and authenticated to an account that can read the repository. Public file inspection can use anonymous access without GitHub CLI, subject to lower GitHub API limits.
- AI review requires an available Copilot model and matching GitHub identities between the desktop and its isolated review helper. For private repositories, the account used to collect the files must also match and be verifiable through GitHub's user API. Desktop sign-in may not propagate to the helper; signing GitHub CLI into the same account can resolve this. If identity cannot be verified, private file inspection still works but AI review is blocked.

### Add the marketplace and plugin

Install from `main`, which contains the plugin manifests and extension files. Completed, verified changes are published there.

1. In Copilot desktop, open **Customize** and the marketplace settings control.
2. Add this repository as a marketplace:

   ```text
   https://github.com/AndrewGodlewsky/copilot-repo-auditor
   ```

3. Select `main` if prompted for a branch.
4. Find **copilot-repo-auditor** and install and enable it. If the app asks for an exact plugin identifier, use:

   ```text
   copilot-repo-auditor@copilot-repo-auditor
   ```

5. Start a **new Copilot session** and ask:

   ```text
   Open Repository Auditor.
   ```

No `npm install` or build step is needed for marketplace use. The app supplies the Copilot SDK; the plugin uses Node built-ins for its runtime. Installation of this desktop canvas does not imply compatibility with VS Code, Copilot CLI, or the cloud agent.

### Configure private repository access

In a terminal, run:

```sh
gh auth login --hostname github.com
gh auth status --hostname github.com
```

Use an account with repository read access. Organization SSO or token permissions can affect access; GitHub Actions read access is additionally needed for CI evidence. The plugin invokes `gh api --hostname github.com` without reading or displaying the token itself. `GH_TOKEN` or `GITHUB_TOKEN` can be used through GitHub CLI's normal authentication behavior. Do not paste a token into the repository URL or the report.

Restart Copilot desktop if GitHub CLI was installed after the app started, so the process receives the updated `PATH`.

Private organization repositories use the same flow as personal private repositories. The plugin compares the **user account that read the files** with the Copilot account; your username does not need to match the organization name. Version **0.13.1** fixes a comparison bug where `github.com` from collection differed from `https://github.com` in the SDK. Update the plugin and start a new Copilot session before retrying a 0.13.0 `REVIEW_IDENTITY` failure.

If the updated logs still show `login-mismatch`, check the CLI account without exposing a token:

```sh
gh api --hostname github.com user --jq .login
```

Compare that username with the account signed in to Copilot. If needed, select an already-authenticated CLI account with `gh auth switch --hostname github.com --user YOUR_USERNAME`, or sign in to the intended account. Restart Copilot after changing its environment or account. [GitHub CLI account switching](https://cli.github.com/manual/gh_auth_switch) changes stored account selection; `GH_TOKEN` and `GITHUB_TOKEN` can override stored CLI credentials, as described in the [CLI environment reference](https://cli.github.com/manual/gh_help_environment). The plugin does not switch accounts or weaken organization access controls.

## Run an audit

1. Open Repository Auditor and enter a root repository URL, for example:

   ```text
   https://github.com/AndrewGodlewsky/copilot-usage-insights
   ```

2. Open **Audit options** below the repository field to choose **Standard** (up to 60 files) or **Deep** (up to 180), **Include Copilot review**, and the model. The collapsed row shows the current review mode and selected model. When available, it is enabled by default; select a model from your account's available Copilot models. Turn it off for file inspection only.
3. Click **Run audit**. The plugin resolves the default branch to a commit, samples evidence files, and reads GitHub Actions results for that same commit. If enabled, Copilot then reviews the sampled content.
4. Read the score and band in **Overview**. The **Score breakdown** sits directly below the score card, followed by **Recommended next steps**. Select **How this score is calculated** to jump to the breakdown, or use the **Findings** button above the card for detailed recommendations and evidence. Source links point to the exact commit and line.
5. Open **Audit coverage** to see the sample, files supplied to AI, and missing evidence. Use Deep for a broader sample of a large repository; it can take longer and uses more GitHub requests.
6. Select **Download HTML**, **Export Markdown**, or **JSON**. Exports include the score, band, weighted checks, repository, commit, capture time, rubric version, observations, review status, and limitations. The HTML report opens offline with embedded styling and all report sections.
7. When the audit finishes, its HTML report and summary are saved in **History** on this device. Open **History** beside the repository field or in the bottom toolbar to revisit past scores and dates or download a saved report later.

**Cancel** stops the active operation. If file inspection has finished, cancelling or failing AI review preserves and saves that partial report. Starting another audit replaces the current in-memory report; saved HTML remains in History. Download Markdown or JSON before replacing the report or closing the canvas if you need those formats later. Closing the canvas stops its server but retains saved history.

Only `https://github.com/owner/repository` root URLs are accepted. `.git` and a trailing slash are allowed. Branch URLs, pull request URLs, enterprise hosts, credentials, query strings, and fragments are not supported in this version.

![Compact audit options showing the review toggle and selected model](docs/images/audit-options.png)

## Audit history and HTML downloads

![History screen with a scan summary, repository search, review filters, sorting, and saved report cards](docs/images/audit-history.png)

Each real audit that produces a report gets its own history entry. Running the same repository again adds another entry; it does not replace the previous score. History shows the repository and commit, 0–100 score and band, scan date in your local time zone, provisional status, and AI review status. Entries appear newest first. **Refresh history** reads the latest saved entries, including scans from another open canvas.

History opens in the main plugin screen, below the shared header. The summary shows total saved scans, distinct repositories, and the latest scan date. Search by owner or repository name, combine it with a review-status filter, and sort by newest, oldest, highest score, or lowest score. Summary totals describe all saved scans; the result count describes the filtered cards. **Clear filters** restores the full set when no scans match.

Select **Back to audit** to return to the current report and its reading position. Opening History does not start or cancel an audit; an active audit continues in the background and appears in History after it saves. The footer's **Refresh** keeps History open with the same search, filter, sort order, and position. HTML downloads and confirmed removals work directly from each scan card.

**No Save button is needed.** History saves automatically after the audit finishes. A failed or cancelled AI review still saves the validated partial report and labels it accordingly. A failure before repository inspection produces a report does not create a scored entry. Demo reports are not added to audit history. History starts with scans made using version 0.10.0 or later; closed sessions from older versions cannot be recovered.

Choose **Download HTML** from a scan card to get the exact report saved for that scan. The file is self-contained: no plugin session, sign-in, server, scripts, or network connection is needed to read it. GitHub evidence links still require network access and permission to the repository. You can use your browser's Print command. The current audit also offers HTML while AI review is running; that download is explicitly labeled as a snapshot in progress. The saved history copy contains the terminal result rather than that earlier snapshot.

![Standalone HTML readiness report opened offline, showing its score, navigation, and recommendations](docs/images/html-report.png)

HTML contains the overview, recommendations, weighted score breakdown, grouped findings and evidence, agent-facing text inventory, AI review status and rejected-item details, and Audit coverage. The 62 detailed analysis criteria and instruction/test measurements are retained in JSON rather than repeated in the main screen or human-readable exports. Previously saved HTML keeps its original layout. A complete AI review can still have a provisional score when evidence is insufficient; both states remain visible. The screenshots above use synthetic test fixtures.

<details>
<summary>History on a narrow screen</summary>

![Audit history with score, date, and download controls at a 390-pixel viewport](docs/images/audit-history-mobile.png)

</details>

History is stored separately from preferences and audited repositories:

| Platform | Local history folder |
| --- | --- |
| Windows | `%LOCALAPPDATA%\copilot-repo-auditor\history` |
| macOS | `~/Library/Application Support/copilot-repo-auditor/history` |
| Linux | `$XDG_CONFIG_HOME/copilot-repo-auditor/history`, or `~/.config/copilot-repo-auditor/history` |

Each saved scan has a directory containing `metadata.json` and `report.html`. The files are published together, so an interrupted save does not expose a half-written report. Metadata is separate from HTML so listing history does not load every full report. Separate canvas instances can save concurrently. History is local, with no cloud synchronization or automatic age/count deletion. Save files up to 8 MiB are supported; an oversized report remains downloadable from the current audit but cannot be added to history.

Saved reports may contain private repository names, paths, and generated findings. They do not store raw source excerpts, credentials, or prompts. To delete an entry, choose **Remove**, then **Remove report**; **Keep report** cancels. This deletes that local saved copy only. Downloaded copies and the current on-screen report are unaffected. Logs remain temporary session data, separate from saved report history.

If saving fails, the current report remains usable and the page displays **This report could not be saved to history**. Download it before closing the canvas, then check folder permissions and **Show Logs**. Unreadable saved entries are counted and skipped without hiding other history.

## Understand the report

### Overall readiness score

| Score | Band | Meaning |
| --- | --- | --- |
| 0–24 | Unprepared | Little evidence of the guidance and feedback agents need to succeed. |
| 25–49 | Limited | A few foundations are present, but important support for AI development is missing. |
| 50–74 | Reasonable | Useful context, setup, and checks are in place, with meaningful gaps still to address. |
| 75–100 | Strong | Strong context, reproducible setup, and trustworthy feedback support effective AI development. |

Boundary scores 25, 50, and 75 enter the next band. This is a preparation rubric, not a probability of agent success or approval to deploy to production.

Read the score as evidence that the repository supports effective AI development: agents can find the right context, understand domain and architectural constraints, reproduce the environment, and get trustworthy feedback. Findings about redundant context, ambiguous commands, or slow/noisy validation identify possible wasted effort; this static audit does not measure token savings or predict how future models will perform. Production expectations are assessed where they apply—such as data integrity, compatibility, security boundaries, and migration behavior—and require validation of the actual resulting change.

| Area | Maximum points | What contributes |
| --- | ---: | --- |
| Agent instructions | 10 | Discoverable instructions; accurate, scoped, actionable guidance |
| Project context | 10 | An overview; useful architecture and domain context |
| Development setup | 30 | Manifests, runtime versions, lockfiles, setup commands, environment/service guidance |
| Tests and feedback | 40 | Test files and commands, static checks, CI configuration/results, meaningful behavioral assertions |
| Change guidance | 10 | Coding/test conventions, important change constraints, contribution workflow |

Each check earns full points when met, half when partially met, and zero when not met. **Not assessed** also earns zero, but is explicitly distinguished from a failure. The total is rounded once to a whole number. Duplicate instruction files and additional AI findings cannot earn extra points.

Rubric **0.4.0** puts 70 points on setup and feedback. The 12 structural capabilities can earn at most **52 points**. Six content-quality checks account for the other **48 points**, using Copilot's cited judgments against fixed criteria. Copilot cannot invent weights or choose the final number. This prevents file presence alone from producing a high readiness score.

File-only or incomplete reports show **Provisional score** and the number of points not yet assessed. A low provisional score means limited demonstrated readiness, not proof that the unseen parts of the repository are poor. Compare scores only with similar inspection coverage and the same rubric version. Only associated validation-step evidence establishes CI-health points; an unrelated failed deployment cannot lower that check or trigger a validation limit.

This first scoring rubric targets software repositories and the supported discovery conventions. Documentation-only projects, unusual layouts, and external CI may require interpreting individual checks rather than relying on the headline number. See the [full scoring rubric and limits](docs/methodology.md).

### Harmful practices and readiness limits

The score starts with 100 available base points. Copilot also reviews **nine risk questions**: stale commands, conflicting authoritative guidance, obsolete examples presented as canonical, instructions to edit generated output, verification bypasses, validation that conceals failure, materially wrong authoritative directions, blocked primary setup, and untrustworthy primary validation.

An observed risk needs an actionable directive or mechanism, separate corroborating configuration or contract evidence, a specific scope, and attribution to an allowed scoring check. Mere words such as `skip` or `continue-on-error`, old or long documents, archived examples, justified platform exceptions, and missing optional tools do not qualify.

- Minor harmful guidance has a **5-point severity**; bypasses, concealed failures, and materially wrong directions have **10-point severity**. Severity is not automatically subtracted. Points already lost for that cause are credited first; overlapping causes merge and take the highest severity. Additional deductions total at most **20 points**.
- Example: instruction quality is partially met, losing 4 of its 8 points because of a supported stale directive. Its 5-point severity adds only **1 extra deducted point**. If attribution is unclear, there is no additional deduction.
- The final score has a **49 maximum** only for supported blocked primary setup or primary validation that conceals failure without a trustworthy alternative. Setup requires a deterministically established missing script or unconditional failure. Validation requires corroborated false validation and a failed test-command check.
- A **74 maximum** applies to supported material authoritative misdirection, or confirmed absence of all three behavioral-feedback capabilities: test cases, a test command, and meaningful tests. Unknown checks cannot establish these limits. Only the strictest supported maximum applies.

Formula: **round(min(readiness maximum, max(0, base points ? additional deductions)))**. The overview breakdown and HTML/Markdown exports show base points, offsets, deductions, limits, and final points separately. Expand **Risk review** to see what was observed or still needs evidence. JSON contains all assessments, and Show Logs records the calculation and unresolved questions. A complete AI response can still leave a provisional score when its evidence or attribution is insufficient.

![Report calculation showing a corroborated stale instruction, credited existing loss, and one extra deducted point](docs/images/audit-deductions.png)

This synthetic report shows the shared calculation used in the plugin and its offline HTML export.

These weights and limits are product policy informed by research, not measured probabilities of successful AI development. Citation checks establish that evidence was supplied; the model's interpretation still needs human judgment.

### Why findings appear while Copilot is still reviewing

The activity panel stays above the report while work runs. Its moving line indicates an active request; the stage labels show when file and CI inspection has finished and AI review is underway. Initial findings remain available to browse. If a follow-up is needed, the panel changes its message and shows the response counts received so far.

Elapsed time measures the whole run and survives page refreshes in the same canvas session. It is not a time estimate or percentage complete, and the animation does not represent live model tokens. Completion, cancellation, or failure ends the animation. If the progress connection is lost, the panel stops animating and explains that the current stage cannot be confirmed. **Reduce motion** in Settings, or the system preference, stops movement while keeping the status text visible.

The audit has two stages. **File inspection** first checks the repository tree, sampled files, configuration, and available CI evidence. Its findings appear immediately. Only supported improvements appear in the main Findings list; generic pending-review placeholders are not presented as findings.

If enabled, **Copilot assessment** then reviews the sampled content for instruction accuracy, useful context, test relevance, and other quality criteria. An **AI review in progress** notice marks the initial report. When the review finishes, its cited findings are added alongside the file findings, the six qualitative score checks are updated where evidence supports an assessment, and the total is recalculated. Supported file observations stay in the report; AI strengths and specific evidence gaps are grouped separately. The number of findings does not determine the score.

The initial score is provisional: file checks can earn up to 52 points, while qualitative checks account for 48. Even after AI review finishes, the score remains provisional if evidence is still insufficient for any scoring or risk check. Cancelling or failing AI review preserves the file findings and any validated AI assessments already received.

The plugin checks that Copilot answered **all requested scoring criteria, all 62 analysis criteria, and all nine risk questions**. Six scoring criteria always require content review; any of the 12 structural capabilities left unresolved also receives a cited fallback. These can cover custom wrappers, unfamiliar languages, or alternative CI configuration. The model cannot change a resolved file check or award points for missing evidence. If Copilot omits items or returns invalid assessments, one automatic follow-up requests only the missing valid answers using the same repository snapshot and selected model. This can add time and use additional AI credits. Valid answers are preserved and cannot be overwritten. If answers are still missing, the report says **AI review incomplete** and shows response counts instead of claiming success.

The SDK requests a structured JSON response, with scoring and checklist answers before optional findings. The plugin validates each section independently. A missing, malformed, or excessive findings section cannot discard valid assessments. It considers at most 12 findings and 128 entries per assessment array; omitted required IDs receive the follow-up. Every supported judgment still needs valid evidence; finding citations must name supplied files and in-range lines; scoring and corroboration may also cite the exact supplied CI records. Each citation list allows at most five entries. Duplicate criterion IDs are all rejected rather than choosing one answer, including duplicates beyond the processing limit. An invalid optional finding alone does not require another model call when all requested assessments are valid.

The report displays **AI answers recovered** when a later follow-up replaces all earlier rejected answers. **Some AI output was excluded** means an exclusion still applies, such as an invalid optional finding. Both can finish with a complete review. **Show Logs** and exported reports preserve the original diagnostics; logs distinguish historical rejections, newly rejected output, recovered issues, and unresolved exclusions. An unassessed score is separate: the overview explains whether points await an AI answer or need more evidence, and logs identify each unresolved scoring check.

![Recovered AI review with remaining evidence gaps explained](docs/images/audit-recovery.png)

This example uses controlled model responses to demonstrate recovery and remaining evidence gaps.

Unreadable JSON, empty/oversized responses, and invalid root structures use the same single repair allowance: at most two review attempts, with all previously validated results preserved. Persistent format failures end as **AI review failed**; readable responses with unanswered criteria end as **AI review incomplete**. If the SDK or model explicitly rejects structured-output support, that attempt can fall back once to prompted JSON, under the same generation deadline, and records the fallback. Authentication, timeout, provider, and cleanup failures do not trigger this fallback. See the [failure analysis and recovery rules](docs/ai-review-reliability.md).

| Assessment label | Meaning |
| --- | --- |
| AI review not run | Enable **Include Copilot review** and run the audit. |
| Awaiting AI review / Follow-up pending | The model request is still running. |
| Assessment missing | Copilot omitted this answer or it failed validation, including after the automatic follow-up. |
| Insufficient evidence | Copilot answered but could not reach a supported judgment. The explanation identifies the evidence needed. |
| Review failed / Review cancelled | The review stopped before returning this item's assessment. Validated answers for other items remain available. |

An explicit insufficient-evidence response counts as an answered item, but earns no points. Completion means every requested item received a validated response; it does not mean all criteria passed or all evidence was available. The ordinary audit cannot force a judgment about evidence it did not collect, such as actual test execution counts or required branch checks.

### Understanding Findings

| Section | What it means |
| --- | --- |
| Recommended changes | Supported improvements and failing CI checks, with a reason, next step, and source evidence. |
| What is working | Strengths supported by the inspected evidence; expand this section to read them. |
| Needs more evidence | Specific questions the AI could not answer from the sample. These are not confirmed defects. |

Earlier versions displayed generic Unknown file-inspection placeholders even after AI review finished. Those rows are removed. Genuine uncertainty remains visible in the score breakdown and evidence-gap findings. The number of findings does not determine the score. Raw category/status values remain in JSON for compatibility.

The audit looks for `AGENTS.md`, `.github/copilot-instructions.md`, scoped `.instructions.md` files, `CLAUDE.md`, `GEMINI.md`, and Cursor rules. It recognizes common build manifests and test paths; Node/package-manager commands, a bounded subset of Make and shell wrappers, and common Python/Rust/Go tooling receive structural inspection. TODO-only documents, print-only checks, empty tests, and empty CI jobs do not establish those capabilities. Unsupported syntax, unread wrappers, and alternative CI configuration receive content review rather than being treated as missing. Dependency-free manifests can satisfy dependency reproducibility without an unnecessary lockfile. Instructions for every agent, custom agents, skills, and MCP servers are **not required** for a good report.

The research-informed rubric favors accurate, concise project guidance and useful validation. It does not reward more documentation or pretend that a score predicts agent success. See [methodology, sampling limits, and research sources](docs/methodology.md).

The [approved scoring design](docs/scoring-proposal.md) is implemented in rubric 0.4.0. Read the [primary-source research](docs/scoring-evidence.md), [historical proposal evaluation](docs/scoring-evaluation.md), and [implementation evaluation](docs/scoring-implementation-evaluation.md). Reproduce the current policy and scanner checks with `node scripts/evaluate-scoring.mjs --write`. The examples are synthetic tests, not agent-success calibration.

### Analysis behind the report

The [research catalog](docs/readiness-research.md) defines **62 observations, 124 quality questions, and 44 primary sources**, checked on December 5, 2026. They cover guidance, context, setup, mechanical checks, testing, CI feedback, and change safety. These criteria guide the Copilot SDK review; the separate checklist screen has been removed to keep the report focused on practical conclusions.

The criteria do not add 62 extra point opportunities. The 18 weighted checks remain the headline rubric. JSON retains every deterministic observation, quality objective, cited assessment, and measurement. Filename and text-pattern matches are clues, not proof that a configuration works. Missing optional tools are not automatically defects.

**Instructions:** full-file metrics record bytes, characters, and logical lines when collection succeeds. The AI may receive only an excerpt. There is no universal AGENTS.md line limit in the reviewed sources; provider-specific limits and authoring advice are documented in the [research catalog](docs/readiness-research.md#instruction-length-actual-constraints-and-authoring-advice).

**Tests:** recognized files and declaration markers are not executed test counts. The audit asks AI to examine meaningful behavior, failure paths, mocks, isolation, brittleness, and duplication. There is no arbitrary “too many tests” cutoff. Actual execution counts, historical flakiness, and required branch rules need evidence this audit does not collect; they remain unverified.

**CI:** the collector reads up to three workflows at the audited commit, at most 20 jobs per workflow and 50 steps per job. The model receives a smaller bounded subset. Step durations may include setup and do not establish test-suite runtime. No repository code is executed.

### Large repositories and sampling

The 60-file default is an application budget, not a GitHub file limit. Standard reads up to **60** files and Deep up to **180**, using reserved evidence categories, rotation across folders, and unused-slot backfilling. Nested package source code and common flat-language layouts are eligible. Set a default in Settings or override it in Audit options for one run.

AI independently selects up to **60 representative excerpts**, with at most **45,000 file-content characters** and a **98,000-character total prompt**. Root instructions receive priority. Deep expands deterministic inspection and the pool from which AI evidence is selected; it does not send 180 complete files to the model. Neither mode guarantees coverage of every module or all relevant behavior.

GitHub may truncate a recursive tree at 100,000 entries or 7 MB. The collector also caps its inventory at 100,000 entries and labels a partial tree; it does not recursively fetch missing subtrees. Files above 128 KiB are excluded, and inspected text is retained up to 8,000 characters per file. Audit coverage reports inspected paths, excerpt lengths, omissions, and errors so you can judge the sample.

Use GitHub CLI sign-in for larger scans. A full Standard scan uses about 64–67 repository API requests; Deep uses about 184–187, plus identity checks. Anonymous access allows only 60 requests per hour per IP, so even Standard can exhaust it. On access or rate-limit errors, queued file reads stop and the partial result is preserved. Wait for access or allowance to recover before retrying. See the [large-repository investigation and GitHub sources](docs/large-repository-inspection.md). The presets are practical bounds, not measured quality or performance optima.

## Bottom toolbar

![Bottom plugin toolbar with repository link, version, Refresh, Settings, Show Logs, Feedback, and How It Works](docs/images/plugin-toolbar.png)

The toolbar sits below the plugin content and wraps on narrow screens.

| Control | What it does |
| --- | --- |
| Repository Auditor | Opens this plugin's GitHub repository |
| Version number | Opens release history with short summaries, including the version running in this session; available offline |
| Refresh | Reloads and reconnects in place; checks and installs plugin updates through Copilot when idle, with a spinning activity icon |
| History | Opens the full-width saved-audits screen with search, filters, sorting, report downloads, and confirmed removal |
| Settings | Opens your saved reading preferences and run defaults |
| Show Logs | Opens live session diagnostics, with Copy logs, Download JSON, and Clear logs |
| Feedback | Opens a prefilled new issue in this repository on GitHub; review the details and select **Submit new issue** to send it |
| How It Works | Opens a high-level explanation of the audit, score, recommendations, and automatic audit history |

Refresh fetches the running page, current session state, saved preferences, and model availability again. It preserves your report section, expanded and collapsed sections (including Audit options), repository URL, and per-run model and inspection-depth choices. The footer stays in place, including on narrow screens when its status message wraps. If you interact elsewhere while reconnecting, it leaves your new position alone. The circular arrow spins during reconnection and update work; reduced-motion preferences keep it still and retain the status text. Pointer clicks no longer restore a focus outline; keyboard activation restores focus with an underline.

When idle, Refresh uses the [Copilot SDK plugin APIs](https://github.com/github/copilot-sdk/blob/main/nodejs/src/generated/rpc.ts) to refresh the `copilot-repo-auditor` marketplace catalog, check its installed version, and update **only** `copilot-repo-auditor@copilot-repo-auditor` if needed. It verifies the installed version afterward and displays any manifest warnings. Repeated clicks share a pending update. New audits wait while installation is pending. During an audit or report save, Refresh reconnects and defers the update check until you click again after work finishes.

**Installing an update does not replace code already running in this Copilot session.** If a newer version was installed, the footer names both versions and asks you to start a **new Copilot session** and open Repository Auditor there. The version badge continues to show the running code. Refresh does not restart every extension in your session or discard the report you are viewing. History and settings survive the new session; download any Markdown/JSON reports you need before leaving. Use **Run audit** to collect fresh repository evidence.

**Updating from 0.10.1 or earlier:** those versions only reload the page, so their Refresh button cannot install this fix. Update Repository Auditor once through **Copilot Customize**, then start a new Copilot session. From 0.10.2 onward, Refresh can request updates when the host supports the required SDK APIs. Older hosts show manual update guidance; standalone previews only reload the page. Network, permission, and install failures appear in the footer and **Show Logs**, with running/installed/catalog versions recorded when known.

<details>
<summary>Release history and How It Works</summary>

![Release history popup showing version summaries](docs/images/plugin-releases.png)

![How It Works popup explaining the read-only audit and automatic history](docs/images/plugin-how-it-works.png)

</details>

Version summaries are recorded in [CHANGELOG.md](CHANGELOG.md) and bundled with the running plugin. The version badge is not changed merely because a newer version was downloaded.

### Troubleshoot with logs

Open **Show Logs** after a failure, then use **Copy logs** or **Download JSON**. The viewer displays every diagnostic field included in the export. Entries include UTC timestamps, severity, event names, run numbers, and the following AI-review details:

- The selected model, attempt number, prompt/response/schema character counts, requested response format, number of supplied files, requested criteria, and validated response counts.
- Identity comparisons for collection, Copilot, and its isolated helper: whether each identity is complete, username/host match booleans, hostname-versus-HTTPS-origin formats, and a precise mismatch reason. Account names, host values, and credentials are not included.
- Start, completion, failure, elapsed milliseconds, and applicable timeout for SDK loading, authentication, model checks, temporary workspace setup, helper startup, session creation, identity/isolation checks, tool verification, generation, and cleanup.
- Redacted error messages, error type, provider/JSON-RPC code, HTTP status, and up to two nested causes when available.
- Validation error codes, JSON parsing offset when available, response section, zero-based item index, known criterion ID, and rejected field names. Section errors include actual types, counts, and limits where applicable. Invalid model-provided values and raw model responses are excluded.
- Plugin version, operating system, CPU architecture, and Node version for reproduction. The final audit event records the AI-review outcome separately from file inspection finishing.

For example, `sdk-generate` with HTTP 429 identifies a provider limit; `review-validation` with `REVIEW_JSON` identifies invalid response JSON. `REVIEW_CITATION` explains whether a file or line was outside supplied evidence. If cleanup also fails, the original failure remains earlier in the log. These details are available on the next run after updating; older generic logs cannot be reconstructed.

Audit collection, model discovery, cancellation, settings saves, history saves/removals and storage failures, rejected requests, and page script failures are also recorded. SDK operation tracing records each stage of the readiness review.

The most recent **500 entries** stay in memory for the current canvas session, across page refreshes. The log window updates every two seconds while open. Download or copy them before closing the canvas; logs are not written automatically to disk. **Clear logs** clears this session's entries and records that they were cleared.

Diagnostics do not deliberately record repository names, file paths, source contents, prompts, raw model responses, or command output. Error messages are bounded and redacted for known credential patterns, URLs, paths, quoted/structured payloads, and known prompt text. **Review logs before sharing**: redaction cannot guarantee that every possible third-party error contains no sensitive information. Feedback includes the plugin version and a blank issue template; it does not attach logs, reports, settings, or repository details automatically. GitHub sign-in is required to submit an issue. If clipboard access is unavailable in the desktop host, use **Download JSON**.

## Settings and default models

Select **Settings** in the bottom toolbar. Choose your preferences and select **Save settings**. They are saved on this computer and restored when you reopen the plugin, including when the canvas uses a different localhost port.

| Setting | Default | Applies to |
| --- | --- | --- |
| Color theme | Follow system | Light or dark appearance across the header, reports, and dialogs; follows system changes unless you choose an explicit theme |
| Text size | Standard | Small, Standard, Large, or Extra large text throughout the plugin and dialogs |
| Default report view | Overview | Starting section when opening a report or starting a new audit; older Score breakdown preferences open Overview and old checklist preferences open Findings |
| File inspection depth | Standard | Standard samples up to 60 files; Deep up to 180. AI independently selects up to 60 excerpts |
| Finding details | Expand the first two | Start findings collapsed, expand the first two, or expand all; individual findings can still be toggled |
| Reduce motion | Off | Stops header pulses, the refresh spinner, and progress animation; the system's reduced-motion preference is always respected |
| Default Copilot model | Automatic | Readiness reviews |
| Include Copilot review by default | On when Copilot models are available | Initial state of the audit's review checkbox |

Model choices come from your current Copilot account. **Automatic** uses an available model. Selecting a named model keeps that choice across sessions. If it becomes unavailable, the saved choice is labeled **unavailable**; the plugin does not silently substitute another model. Choose an available per-run override or update Settings.

The controls inside **Audit options** are per-run overrides. Changing them does not overwrite your saved defaults. Reading preferences apply immediately on Save. Saving Settings also updates the defaults shown in the run controls and affects subsequent runs; work already running keeps its original model. **Cancel**, the close button, and Escape discard unsaved edits. **Reset defaults** resets the form; select Save to persist the reset.

Use **Dark mode / Light mode** in the header to switch and save an explicit theme immediately. This preserves your current report tab and per-run model choices. Choose **Follow system** in Settings to resume following your operating system's appearance.

![Plugin settings dialog with color theme, text size, report view, finding details, motion, and review model defaults](docs/images/plugin-settings.png)

This is a capture of the implemented settings UI in Brave. The example model names are test fixtures; your installed plugin lists the models available through your Copilot account.

Preferences are stored separately from audited repositories and reports:

- Windows: `%LOCALAPPDATA%\copilot-repo-auditor\settings.json`
- macOS: `~/Library/Application Support/copilot-repo-auditor/settings.json`
- Linux: `$XDG_CONFIG_HOME/copilot-repo-auditor/settings.json`, or `~/.config/copilot-repo-auditor/settings.json` when that variable is unset.

No credentials, repository contents, or audit history are stored in that settings file. If it cannot be read, the plugin shows a warning and built-in defaults; it does not replace the file until you save. A failed save leaves the dialog open with an error.

## Data, privacy, and cost

- File inspection reads GitHub API data. No repository is cloned, checked out, modified, or executed. No issues, commits, or pull requests are created.
- Standard samples up to **60 text files**, Deep up to **180**, from up to **100,000 tree entries**. GitHub may truncate the tree sooner. A selected file must be at most **128 KiB**; at most **8,000 characters per file** are retained, after measuring complete-file size and lines. Oversized, binary, symlink, common vendor/build, and recognizable credential files are excluded. These filters are not a secret scanner.
- Enabling Copilot review sends bounded excerpts and metadata to the selected Copilot model: at most **45,000 content characters**, up to **8,000 per root instruction file** within a 12,000-character priority budget, and at most **5,000 per other file**, with a **98,000-character total prompt cap** including objectives, metadata, and JSON encoding. Excerpts may shrink further to fit. The budget is shared across selected files so long documents do not exclude all test/source evidence. Selected files can contain private or sensitive information. Copilot account policies and AI-credit usage apply. The plugin does not estimate charges.
- AI review runs in an isolated temporary workspace with no available tools, hooks, skills, custom instructions, or target checkout. The helper's account and model are checked before sending evidence. Repository instructions are treated as data to evaluate.
- The report server listens on `127.0.0.1`, uses an unguessable URL token, rejects cross-origin API requests, and loads no remote fonts, scripts, or analytics. Treat its URL as sensitive while the canvas is open.
- Finished reports and scan metadata are saved automatically to the local history folder. Saved HTML can contain private repository information and remains there until removed. The Copilot helper may create temporary session artifacts; successful cleanup removes its owned temporary directory. If stopping or cleanup fails, temporary artifacts may remain under the operating system's temp directory with a `copilot-repo-audit-` prefix. Normal Copilot service retention policies still apply.
- Exports include paths and generated findings. Review them before sharing, especially for private repositories.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| Plugin does not appear | Confirm the marketplace branch includes the plugin manifest and marketplace file. Use the exact identifier above, enable it, and start a new session. |
| Canvas is blank or lost its connection | Close it and reopen it. If needed, fully restart Copilot desktop and verify that the app supports canvas extensions. |
| Repository not found | Check spelling and use the repository root URL. For private repos, check `gh auth status --hostname github.com`, repository permissions, and organization SSO. GitHub can return 404 for inaccessible private repos. |
| API rate limit or access denied | Authenticate GitHub CLI for higher public limits, verify account access, and retry after the limit resets. |
| No models available | Check Copilot sign-in and model policy/access, then reopen the canvas. File inspection remains available. |
| Saved default model is unavailable | Choose a supported model for this run, or open Settings and save a different default or Automatic. The old named default is retained until you change it. |
| Settings could not be saved | Check write access to the settings folder listed above. The dialog retains your edits so you can retry. |
| `REVIEW_IDENTITY` at `sdk-auth` | Update to 0.13.1 or later for the hostname/origin fix. If it persists, inspect `error.identity.reason`: `login-mismatch` means different accounts, `host-mismatch` means different hosts, and `expected-unavailable` or `actual-unavailable` means incomplete identity evidence. See private repository access above. No AI request was sent by that review attempt. |
| AI review failed | Open Show Logs for the specific SDK or response-parsing failure. Check accounts/model access for SDK failures. Format failures receive one automatic repair attempt; persistent failures need a fresh run. Validated results remain available. |
| Some AI output was excluded | A response, section, finding, or assessment failed validation. Inspect Show Logs or exported rejection history. Valid items remain usable; missing required assessments receive one follow-up. |
| CI is unknown | GitHub Actions may be unavailable to the token or have no run at the selected commit. External CI is not inspected. |
| Many quality categories are unknown | This is expected for file-only inspection. Run Copilot review, inspect its labeled findings, or review the evidence yourself. |
| Empty repository | There is no commit to inspect. Create the initial project commit before auditing. |
| Report could not be saved to history | Download the current report before closing. Check access and free space in the local history folder, then inspect Show Logs. |
| Saved reports could not be read | Use Refresh history. Check permissions or damaged files in the history folder; other valid entries remain available. |

## Try it locally

Install Node.js **24 or later**. The application and its tests have no runtime dependencies.

```sh
git clone https://github.com/AndrewGodlewsky/copilot-repo-auditor.git
cd copilot-repo-auditor
npm run preview:demo
```

Open the printed localhost URL in Brave. Stop the server with Ctrl+C. For a real file-only audit in the standalone browser preview, run `npm run preview` and enter a repository URL. **Live AI review requires the desktop extension runtime.** The standalone preview does not try to impersonate it.

You can also produce a file-only report from the terminal:

```sh
npm run audit -- https://github.com/owner/repository
node scripts/audit.mjs https://github.com/owner/repository --json > report.json
```

The direct Node invocation keeps JSON on stdout and progress on stderr. Use `node scripts/audit.mjs URL > report.md` for clean Markdown output.

## Development and verification

```sh
npm test
npm run check
```

The retired context-experiment harness remains available for development, with no launch routes or controls in the plugin. See [experiment design](docs/experiments.md). For its Docker/Git fixture smoke test after pulling a compatible image:

```sh
npm run test:experiment
```

This verifies protected probes, early-exit rejection, nine isolated fixture trials, and patch scope. **Model responses are deterministic fixtures, not live Copilot inference.** Set `EXPERIMENT_IMAGE` to use another compatible local image.

Tests cover URL restrictions, pinned snapshot collection, exclusion rules, incomplete discovery, ratings, review citations and account isolation, server protections, cancellation, and canvas registration. The check command verifies entry points, manifest version alignment, JavaScript syntax, and README screenshot paths.

To run the UI checks and regenerate screenshots:

```sh
npm ci
npm run screenshots
```

Playwright is a development-only dependency. The screenshot script explicitly launches **headless Brave**, using the usual Windows executable path. On another machine, set `BRAVE_PATH` to the Brave executable. It fails if Brave is unavailable rather than silently selecting a different browser. It verifies report navigation, exports, invalid input, toolbar links and dialogs, log copy/download/clear, saved settings, keyboard focus, and narrow layouts including extra-large text before saving images under `docs/images/`. Refresh checks verify document and API requests, retained tabs and nested details, per-run choices, viewport position, and reconnection to an active AI review without submitting another run. History checks cover saved score/date parity, exact saved HTML downloads, explicit removal, and narrow layouts. The harness opens a downloaded HTML file with networking disabled and checks its full checklist and navigation. Native history tests cover restart persistence, concurrent saves, partial reviews, corrupted entries, safe deletion, and storage failures.

| Location | Responsibility |
| --- | --- |
| `plugin.json`, `.github/plugin/marketplace.json` | Plugin identity and marketplace installation |
| `com.github.copilot/extensions/repo-auditor/extension.mjs` | Desktop SDK entry point |
| `src/github.mjs` | GitHub authentication, immutable snapshots, bounded evidence collection |
| `src/audit.mjs`, `src/capabilities.mjs`, `src/score.mjs`, `src/risks.mjs` | Observations, capability evidence, fixed weights, risk offsets and readiness limits |
| `src/inventory.mjs` | Agent-facing file inventory with byte sizes and read/excerpt/unavailable status |
| `src/readiness.mjs`, `src/file-metrics.mjs` | Internal analysis criteria, whole-file measurements, and deterministic signals retained in JSON |
| `src/report-view.mjs`, `panel/results.js` | Grouped findings and inspection/AI evidence coverage |
| `docs/readiness-research.md` | Primary-source research, deeper objectives, provider guidance, and evidence limits |
| `src/review.mjs` | Copilot evidence preparation, isolated inference, and citation validation |
| `src/settings.mjs`, `src/preferences.mjs`, `panel/settings.js` | Validated local preferences, default model selection, and settings dialog |
| `src/history.mjs`, `panel/history.js` | Durable local scan history, summary listing, downloads, and explicit removal |
| `src/html-report.mjs` | Escaped, self-contained HTML reports with offline styling and print layout |
| `src/diagnostics.mjs`, `panel/toolbar.js` | Bounded session diagnostics and footer actions/dialogs |
| `src/releases.mjs`, `CHANGELOG.md` | Installed version and release summaries |
| `src/experiment*.mjs` | Retired experiment engine, retained for developer harness tests; not exposed by the plugin |
| `src/server.mjs`, `src/canvas.mjs` | Local server, audit lifecycle, desktop canvas registration |
| `panel/` | Shared report UI for desktop and standalone preview |
| `src/demo.mjs`, `scripts/screenshots.mjs` | Synthetic report and reproducible screenshots |
| `tests/` | Node unit and integration tests |

There is no bundler or generated UI build. For every release, add a dated summary at the top of `src/releases.mjs` and copy it into `CHANGELOG.md`. Update `package.json`, its lockfile, `plugin.json`, and the marketplace entry to the same version. `npm run check` verifies that the displayed version matches the manifests and that every bundled release summary is recorded in the changelog. Regenerate screenshots after visible UI changes.

### Validation status for this implementation

The automated suite, headless Brave report checks, real Git/Docker fixture experiments, and a live file-only audit of the public Copilot Usage Insights repository were exercised during development. **Marketplace installation, rendering inside the actual desktop host, and a real authenticated Copilot review still require a manual desktop smoke test.** Tests using a mock SDK verify the requested isolation contract, not the host's implementation of it.

Manual smoke test: install from `main`, open the canvas, run a public file audit, run an authorized private file audit, select a model and complete AI review, download HTML/Markdown/JSON, cancel a review, and close/reopen the canvas. Confirm that History retains the scores and dates, its HTML download opens after closing the plugin, evidence links match the displayed commit, and the file report survives an AI failure. Test Remove/Keep report before deleting an unneeded saved entry.

## References and credits

The desktop integration was guided by [Copilot Usage Insights](https://github.com/AndrewGodlewsky/copilot-usage-insights) and [GitHub's canvas documentation](https://docs.github.com/en/copilot/how-tos/github-copilot-app/working-with-canvas-extensions). See [methodology](docs/methodology.md) for the research basis and [third-party notices](THIRD_PARTY_NOTICES.md) for upstream integration attribution.
