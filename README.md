# Repository Auditor for AI development

<img src="assets/repo-auditor.png" width="64" height="64" alt="Repository Auditor: a teal checkmark in an open circle">

Give Repository Auditor a GitHub repository URL and get an **AI development readiness score from 0 to 100**. The central question is: **can an AI developer understand the intended outcome, make a maintainable change that fits the project, and verify it without unnecessary guessing, discovery, or retries?**

The audit assesses the repository's preparation for development by AI across coding agents. It looks for accessible product and domain context, accurate instructions, reproducible setup, meaningful validation, and explicit constraints for production work. Useful context should help agents build the right thing; executable checks should expose mistakes before they reach users. The goal is better aligned changes with less avoidable effort as AI takes on more development work.

The plugin opens inside **GitHub Copilot desktop**, and the **Copilot SDK supplies its AI analysis**. Copilot compatibility is not the readiness standard. The audit combines repeatable file and CI checks with an optional qualitative review, and reads public repositories and private repositories your GitHub account can access. **The ordinary readiness audit never executes repository code.** A separate, explicitly started **context experiment** runs code in offline Docker containers and returns a proposed patch.

## What you get

- Five areas: agent instructions, project context, development setup, tests and feedback, and change guidance.
- A full-width Overview with one **0–100 score**, a readiness band, and recommended next steps. Top buttons switch between Overview, Findings, Readiness checklist, and Inspection limits.
- A **Score breakdown** directly below the overview score card, showing 18 weighted checks, earned points, explanations, and evidence.
- Prioritized improvements, explanations, and source links pinned to the inspected commit.
- Clearly labeled Copilot judgments alongside file observations. Having `AGENTS.md` is not treated as proof of good instructions.
- Inspection limits showing incomplete trees, unreadable files, sampling, and unavailable CI evidence.
- An exported inventory of discovered agent-facing Markdown, instruction/rule files, and skills, with Git byte sizes and inspection status. Inventory presence is not evidence that an agent opened or used a file.
- Downloadable standalone HTML, Markdown, and JSON reports, including the full findings, score breakdown, checklist, and limitations.
- Local **History** with past repositories, scores, scan dates, and saved HTML downloads. Repeated scans are kept separately and survive closing the plugin.
- A separate SDK-powered context experiment: claim classification, executable rule replacements, three fresh trials per text condition, blinded judging, exposure logs, and a validated proposed patch.
- A bottom toolbar with saved settings, audit history, release notes, diagnostic logs, GitHub feedback, and a **How It Works** guide.
- A blue header with green checkmarks and a glowing pulse along the Guide, Build, and Verify connectors. Saved light, dark, or system appearance, adjustable text size, report views, finding details, motion, and model defaults.
- An animated activity panel with the actual stage and elapsed time while inspection, AI review, or experiments run.
- A **62-item Readiness checklist** with deterministic observations and two deeper Copilot quality questions per item, researched against 44 primary sources.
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

### Context experiment

![Context experiment with a blinded scorecard, a minimal-guidance decision, claim classifications, and separate file-read and injected-context counts](docs/images/context-experiment.png)

This screenshot uses the synthetic experiment demo. Its scores illustrate the report format; they are not measured outcomes for a real repository.

<details>
<summary>Detailed readiness checklist: measurements, signals, and Copilot judgments</summary>

![Readiness checklist with instruction measurements, test evidence, deterministic observations, and a cited illustrative Copilot assessment](docs/images/readiness-checklist.png)

The demo includes four illustrative checklist judgments. Other items remain unknown; this screenshot is not a live Copilot evaluation.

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

## Run an audit

1. Open Repository Auditor and enter a root repository URL, for example:

   ```text
   https://github.com/AndrewGodlewsky/copilot-usage-insights
   ```

2. Choose whether to **Include Copilot review**. When available, it is enabled by default; select a model from your account's available Copilot models. Turn it off for file inspection only.
3. Click **Run audit**. The plugin resolves the default branch to a commit, samples evidence files, and reads GitHub Actions results for that same commit. If enabled, Copilot then reviews the sampled content.
4. Read the score and band in **Overview**. The **Score breakdown** sits directly below the score card, followed by **Recommended next steps**. Select **How this score is calculated** to jump to the breakdown, or use the **Findings** button above the card for detailed recommendations and evidence. Source links point to the exact commit and line.
5. Read **Inspection limits** before treating an unknown observation as a missing capability.
6. Select **Download HTML**, **Export Markdown**, or **JSON**. Exports include the score, band, weighted checks, repository, commit, capture time, rubric version, observations, review status, and limitations. The HTML report opens offline with embedded styling and all report sections.
7. When the audit finishes, its HTML report and summary are saved in **History** on this device. Open History in the bottom toolbar to revisit past scores and dates or download a saved report later.

**Cancel** stops the active operation. If file inspection has finished, cancelling or failing AI review preserves and saves that partial report. Starting another audit replaces the current in-memory report; saved HTML remains in History. Download Markdown or JSON before replacing the report or closing the canvas if you need those formats later. Closing the canvas stops its server but retains saved history.

Only `https://github.com/owner/repository` root URLs are accepted. `.git` and a trailing slash are allowed. Branch URLs, pull request URLs, enterprise hosts, credentials, query strings, and fragments are not supported in this version.

## Audit history and HTML downloads

![Saved audit history showing example repositories, scores, scan dates, review status, and HTML downloads](docs/images/audit-history.png)

Each real audit that produces a report gets its own history entry. Running the same repository again adds another entry; it does not replace the previous score. History shows the repository and commit, 0–100 score and band, scan date in your local time zone, provisional status, and AI review status. Entries appear newest first. **Refresh history** reads the latest saved entries, including scans from another open canvas.

History saves after the audit finishes. A failed or cancelled AI review still saves the validated partial report and labels it accordingly. A failure before repository inspection produces a report does not create a scored entry. Demo reports and context experiments are not added to audit history. History starts with scans made using this version; closed sessions from older versions cannot be recovered.

Choose **Download HTML** from a history row to get the exact report saved for that scan. The file is self-contained: no plugin session, sign-in, server, scripts, or network connection is needed to read it. GitHub evidence links still require network access and permission to the repository. You can use your browser's Print command. The current audit also offers HTML while AI review is running; that download is explicitly labeled as a snapshot in progress. The saved history copy contains the terminal result rather than that earlier snapshot.

![Standalone HTML readiness report opened offline, showing its score, navigation, and recommendations](docs/images/html-report.png)

HTML contains the overview, recommendations, weighted score breakdown, findings and evidence, all 62 readiness checks and quality objectives, instruction and test measurements, agent-facing text inventory, AI review status and rejected-item details, and inspection limits. A complete AI review can still have a provisional score when evidence is insufficient; both states remain visible. The screenshots above use synthetic test fixtures.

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
| Agent instructions | 20 | Discoverable instructions; accurate, scoped, actionable guidance |
| Project context | 15 | An overview; useful architecture and domain context |
| Development setup | 20 | Manifests, runtime versions, lockfiles, setup commands, environment/service guidance |
| Tests and feedback | 30 | Test files and commands, static checks, CI configuration/results, meaningful behavioral assertions |
| Change guidance | 15 | Coding/test conventions, important change constraints, contribution workflow |

Each check earns full points when met, half when partially met, and zero when not met. **Not assessed** also earns zero, but is explicitly distinguished from a failure. The total is rounded once to a whole number. Duplicate instruction files and additional AI findings cannot earn extra points.

The 12 structural checks can earn at most **45 points**. Six content-quality checks account for the other **55 points**, using Copilot's cited judgments against fixed criteria. Copilot cannot invent weights or choose the final number. This prevents file presence alone from producing a high readiness score.

File-only or incomplete reports show **Provisional score** and the number of points not yet assessed. A low provisional score means limited demonstrated readiness, not proof that the unseen parts of the repository are poor. Compare scores only with similar inspection coverage and the same rubric version. A failing CI check is flagged next to the score even if the total is high.

This first scoring rubric targets software repositories and the supported discovery conventions. Documentation-only projects, unusual layouts, and external CI may require interpreting individual checks rather than relying on the headline number. See the [full scoring rubric and limits](docs/methodology.md).

### Why findings appear while Copilot is still reviewing

The activity panel stays above the report while work runs. Its moving line indicates an active request; the stage labels show when file and CI inspection has finished and AI review is underway. Initial findings remain available to browse. If a follow-up is needed, the panel changes its message and shows the response counts received so far.

Elapsed time measures the whole run and survives page refreshes in the same canvas session. It is not a time estimate or percentage complete, and the animation does not represent live model tokens. Completion, cancellation, or failure ends the animation. If the progress connection is lost, the panel stops animating and explains that the current stage cannot be confirmed. **Reduce motion** in Settings, or the system preference, stops movement while keeping the status text visible.

The audit has two stages. **File inspection** first checks the repository tree, sampled files, configuration, and available CI evidence. Its findings appear immediately. Some are observations or questions to investigate; an **Unknown** item is not a confirmed defect.

If enabled, **Copilot assessment** then reviews the sampled content for instruction accuracy, useful context, test relevance, and other quality criteria. An **AI review in progress** notice marks the initial report. When the review finishes, its cited findings are added alongside the file findings, the six qualitative score checks are updated where evidence supports an assessment, and the total is recalculated. The original observations stay in the report, so related items from the two sources can overlap. The number of findings does not determine the score.

The initial score is provisional: file checks can earn up to 45 points, while qualitative checks account for 55. Even after AI review finishes, the score remains provisional if evidence is still insufficient for any scoring check. Cancelling or failing AI review preserves the file findings and any validated AI assessments already received.

The plugin checks that Copilot answered **all six scoring criteria and all 62 checklist items**. If it omits items or returns invalid assessments, one automatic follow-up requests only those missing valid answers using the same repository snapshot and selected model. Rejected criteria include specific correction guidance. This can add time and use additional AI credits. Valid answers are preserved and cannot be overwritten by the follow-up. If answers are still missing, the report says **AI review incomplete** and shows response counts instead of claiming success. Rerun with an available model to try again.

The SDK requests a structured JSON response, with scoring and checklist answers before optional findings. The plugin validates each section independently. A missing, malformed, or excessive findings section cannot discard valid assessments. It considers at most 12 findings and 128 entries per assessment array; omitted required IDs receive the follow-up. Every supported judgment still needs valid evidence; finding and scoring citations must name supplied files and in-range lines, with at most five citations per item. Duplicate criterion IDs are all rejected rather than choosing one answer, including duplicates beyond the processing limit. An invalid optional finding alone does not require another model call when all 68 required assessments are valid.

The report displays **Some AI output was excluded** whenever a response, section, or item was rejected. **Show Logs** and exported reports retain the attempt, section, item index when applicable, known criterion, and rejection reason. Logs also distinguish the actual type, item/character count, and limit. This history remains visible after a successful repair.

Unreadable JSON, empty/oversized responses, and invalid root structures use the same single repair allowance: at most two review attempts, with all previously validated results preserved. Persistent format failures end as **AI review failed**; readable responses with unanswered criteria end as **AI review incomplete**. If the SDK or model explicitly rejects structured-output support, that attempt can fall back once to prompted JSON, under the same generation deadline, and records the fallback. Authentication, timeout, provider, and cleanup failures do not trigger this fallback. See the [failure analysis and recovery rules](docs/ai-review-reliability.md).

| Assessment label | Meaning |
| --- | --- |
| AI review not run | Enable **Include Copilot review** and run the audit. |
| Awaiting AI review / Follow-up pending | The model request is still running. |
| Assessment missing | Copilot omitted this answer or it failed validation, including after the automatic follow-up. |
| Insufficient evidence | Copilot answered but could not reach a supported judgment. The explanation identifies the evidence needed. |
| Review failed / Review cancelled | The review stopped before returning this item's assessment. Validated answers for other items remain available. |

An explicit insufficient-evidence response counts as an answered item, but earns no points. Completion means every requested item received a validated response; it does not mean all criteria passed or all evidence was available. The ordinary audit cannot force a judgment about evidence it did not collect, such as actual test execution counts or required branch checks.

### Observation ratings

| Rating | Interpretation |
| --- | --- |
| Ready | The specific observation is supported, such as a recognized instruction entry point. It does not mean all instructions are correct or that tests are sufficient. |
| Needs attention | An observed gap or a labeled Copilot judgment suggests an improvement. |
| Blocked | A workflow failed, timed out, requires action, or failed to start at the audited commit. Inspect its logs; a failed workflow is not necessarily a failing test. |
| Unknown | There is not enough evidence to reach a conclusion. Missing access and unreviewed quality belong here. |
| Not applicable | A criterion does not appear relevant and should be confirmed by the repository owner. |

Category observations are deterministic. Copilot's content assessments appear in Findings and contribute to the six explicit content-quality score checks, with their own labels and citations; they do not silently overwrite file observations. A category can therefore have a ready file observation and a Copilot suggestion for improving its content.

The audit looks for `AGENTS.md`, `.github/copilot-instructions.md`, scoped `.instructions.md` files, `CLAUDE.md`, `GEMINI.md`, and Cursor rules. It recognizes common build manifests and test paths; npm check scripts receive deterministic parsing. Other ecosystems receive manifest discovery and optional content review. Instructions for every agent, custom agents, skills, and MCP servers are **not required** for a good report.

The research-informed rubric favors accurate, concise project guidance and useful validation. It does not reward more documentation or pretend that a score predicts agent success. See [methodology, sampling limits, and research sources](docs/methodology.md).

### Detailed readiness checklist

Open **Readiness checklist** for the deeper analysis. The [research catalog](docs/readiness-research.md) contains **62 observations, 124 quality questions, and 44 primary sources**, checked on December 5, 2026. The implementation groups the items as follows:

| Area | Items | Examples |
| --- | ---: | --- |
| Guidance | 10 | Instruction entry points, size, scope, references, duplication, consistency, commands, enforcement, maintenance |
| Context | 7 | Purpose, architecture, invariants, domain contracts, examples, navigation, generated-file boundaries |
| Setup | 8 | Manifests, runtimes, package managers, locks, bootstrap order, environment examples, services/data, portable environments |
| Mechanical checks | 7 | Build, lint, types, test runner configuration, formatting, inclusion/exclusions, targeted validation |
| Testing | 16 | Test inventory, declaration markers, collected/executed counts, skip/focus, assertions, risk and boundaries, mocks, isolation, brittleness, duplication, timing, retries, coverage, mutation |
| CI feedback | 8 | Triggers, commit outcomes, step evidence, report declarations, parallelism, failure propagation, required checks, permissions |
| Change safety | 6 | Contribution workflow, ownership, compatibility, migrations, security boundaries, release validation |

Each item shows **Signal: Observed / Not observed / Unknown** separately from **Copilot: Strong / Needs attention / Unknown / Not applicable**. Expand an item to see the deterministic observation, two quality objectives, cited assessment, and next step. Filename and text-pattern matches are clues, not confirmation that a configuration works; matches can occur in comments or examples.

The same isolated **GitHub Copilot SDK** review receives the entire checklist, bounded file evidence, measurements, and available CI metadata. It is asked to assess every item and use those details to inform the existing six content-quality score checks. Responses are validated against known IDs, statuses, and the exact files/lines or CI records supplied. Omitted judgments remain unknown. Required branch rules and actual runner-collected/executed counts are forced to unknown because this version does not collect their required evidence.

The detailed checklist **does not add 62 extra point opportunities**. The 18 weighted scoring checks remain the headline rubric. Optional tools, more documentation, or more test files do not earn automatic credit. Markdown and JSON exports include all checklist items, measurements, objectives, and available assessments.

**Instruction length:** the table reports original blob bytes and, when a complete collector read was possible, Unicode characters, logical lines, and inspection status. JSON also includes nonblank lines. CRLF/CR count as line breaks; a final terminator does not add an extra line. Copilot may receive a shorter excerpt even when full-file measurements exist. There is no universal AGENTS.md line limit in the reviewed sources. Codex's default 32 KiB project instruction budget is cumulative and configurable; Claude's under-200-line CLAUDE.md target is advisory. GitHub removed Copilot code review's old 4,000-character cap in June 2026. The checklist supplies this context without inventing a universal failure threshold; see the [provider-specific evidence](docs/readiness-research.md#instruction-length-actual-constraints-and-authoring-advice).

**Test quantity and value:** recognized test-like code files and declaration markers in sampled files are different from collected or executed cases. Parameterized/generated tests and unsupported conventions can change the actual count. The audit reports actual executed test count as **Unknown** rather than guessing. It measures byte-identical complete sampled test files as a review lead and asks Copilot to assess meaningful behavior, failure paths, mocks, isolation, brittleness, and redundant coverage. There is no arbitrary “too many tests” cutoff. Test bloat requires concrete evidence of redundant behavior or unnecessary maintenance/runtime cost, while retaining useful regression protection.

**CI evidence:** up to three workflows at the audited commit are inspected for the selected run attempt, with at most 20 jobs per workflow and 50 steps per job. Job and step durations include setup and non-test work, so they are not automatically test-suite durations. The model receives a smaller bounded subset. CI artifacts, historical flake rates, coverage/mutation results, branch rules, and runner collection are not fetched or executed in this version. Tracked test reports and configuration are signals whose provenance and applicability still need review.

## Bottom toolbar

![Bottom plugin toolbar with repository link, version, Refresh, Settings, Show Logs, Feedback, and How It Works](docs/images/plugin-toolbar.png)

The toolbar sits below the plugin content and wraps on narrow screens.

| Control | What it does |
| --- | --- |
| Repository Auditor | Opens this plugin's GitHub repository |
| Version number | Opens release history with short summaries, including the version running in this session; available offline |
| Refresh | Reloads and reconnects in place; checks and installs plugin updates through Copilot when idle, with a spinning activity icon |
| History | Lists saved repository scans, scores, dates, review status, and HTML downloads; lets you remove saved entries |
| Settings | Opens your saved reading preferences and run defaults |
| Show Logs | Opens live session diagnostics, with Copy logs, Download JSON, and Clear logs |
| Feedback | Opens a prefilled new issue in this repository on GitHub; review the details and select **Submit new issue** to send it |
| How It Works | Opens a high-level explanation of the audit, score, recommendations, and separate experiment workflow |

Refresh fetches the running page, current session state, saved preferences, and model availability again. It preserves your report tab or category, expanded and collapsed sections, repository URL, per-run model choices, and experiment image. The footer stays in place, including on narrow screens when its status message wraps. If you interact elsewhere while reconnecting, it leaves your new position alone. The circular arrow spins during reconnection and update work; reduced-motion preferences keep it still and retain the status text. Pointer clicks no longer restore a focus outline; keyboard activation restores focus with an underline.

When idle, Refresh uses the [Copilot SDK plugin APIs](https://github.com/github/copilot-sdk/blob/main/nodejs/src/generated/rpc.ts) to refresh the `copilot-repo-auditor` marketplace catalog, check its installed version, and update **only** `copilot-repo-auditor@copilot-repo-auditor` if needed. It verifies the installed version afterward and displays any manifest warnings. Repeated clicks share a pending update. New audits wait while installation is pending. During an audit, experiment, or report save, Refresh reconnects and defers the update check until you click again after work finishes.

**Installing an update does not replace code already running in this Copilot session.** If a newer version was installed, the footer names both versions and asks you to start a **new Copilot session** and open Repository Auditor there. The version badge continues to show the running code. Refresh does not restart every extension in your session or discard the report you are viewing. History and settings survive the new session; download any Markdown/JSON reports you need before leaving. Use **Run audit** to collect fresh repository evidence.

**Updating from 0.10.1 or earlier:** those versions only reload the page, so their Refresh button cannot install this fix. Update Repository Auditor once through **Copilot Customize**, then start a new Copilot session. From 0.10.2 onward, Refresh can request updates when the host supports the required SDK APIs. Older hosts show manual update guidance; standalone previews only reload the page. Network, permission, and install failures appear in the footer and **Show Logs**, with running/installed/catalog versions recorded when known.

<details>
<summary>Release history and How It Works</summary>

![Release history popup showing version summaries](docs/images/plugin-releases.png)

![How It Works popup explaining the read-only audit and separate context experiments](docs/images/plugin-how-it-works.png)

</details>

Version summaries are recorded in [CHANGELOG.md](CHANGELOG.md) and bundled with the running plugin. The version badge is not changed merely because a newer version was downloaded.

### Troubleshoot with logs

Open **Show Logs** after a failure, then use **Copy logs** or **Download JSON**. The viewer displays every diagnostic field included in the export. Entries include UTC timestamps, severity, event names, run numbers, and the following AI-review details:

- The selected model, attempt number, prompt/response/schema character counts, requested response format, number of supplied files, requested criteria, and validated response counts.
- Start, completion, failure, elapsed milliseconds, and applicable timeout for SDK loading, authentication, model checks, temporary workspace setup, helper startup, session creation, identity/isolation checks, tool verification, generation, and cleanup.
- Redacted error messages, error type, provider/JSON-RPC code, HTTP status, and up to two nested causes when available.
- Validation error codes, JSON parsing offset when available, response section, zero-based item index, known criterion ID, and rejected field names. Section errors include actual types, counts, and limits where applicable. Invalid model-provided values and raw model responses are excluded.
- Plugin version, operating system, CPU architecture, and Node version for reproduction. The final audit event records the AI-review outcome separately from file inspection finishing.

For example, `sdk-generate` with HTTP 429 identifies a provider limit; `review-validation` with `REVIEW_JSON` identifies invalid response JSON. `REVIEW_CITATION` explains whether a file or line was outside supplied evidence. If cleanup also fails, the original failure remains earlier in the log. These details are available on the next run after updating; older generic logs cannot be reconstructed.

Audit collection, model discovery, experiment stages, cancellation, settings saves, history saves/removals and storage failures, rejected requests, and page script failures are also recorded. Detailed SDK operation tracing currently applies to the ordinary readiness audit; separate experiments retain their stage logs and downloadable experiment evidence.

The most recent **500 entries** stay in memory for the current canvas session, across page refreshes. The log window updates every two seconds while open. Download or copy them before closing the canvas; logs are not written automatically to disk. **Clear logs** clears this session's entries and records that they were cleared.

Diagnostics do not deliberately record repository names, file paths, source contents, prompts, raw model responses, or command output. Error messages are bounded and redacted for known credential patterns, URLs, paths, quoted/structured payloads, and known prompt text. **Review logs before sharing**: redaction cannot guarantee that every possible third-party error contains no sensitive information. They are separate from the full experiment JSON, which can contain sensitive transcripts and repository content. Feedback includes the plugin version and a blank issue template; it does not attach logs, reports, settings, or repository details automatically. GitHub sign-in is required to submit an issue. If clipboard access is unavailable in the desktop host, use **Download JSON**.

## Settings and default models

Select **Settings** in the bottom toolbar. Choose your preferences and select **Save settings**. They are saved on this computer and restored when you reopen the plugin, including when the canvas uses a different localhost port.

| Setting | Default | Applies to |
| --- | --- | --- |
| Color theme | Follow system | Light or dark appearance across the header, reports, experiments, and dialogs; follows system changes unless you choose an explicit theme |
| Text size | Standard | Small, Standard, Large, or Extra large text throughout the plugin and dialogs |
| Default report view | Overview | Starting section when opening a report or starting a new audit; older Score breakdown preferences now open Overview |
| Finding details | Expand the first two | Start findings collapsed, expand the first two, or expand all; individual findings can still be toggled |
| Reduce motion | Off | Stops header pulses, the refresh spinner, and progress animation; the system's reduced-motion preference is always respected |
| Default Copilot model | Automatic | Readiness reviews and experiment actors |
| Include Copilot review by default | On when Copilot models are available | Initial state of the audit's review checkbox |
| Default judge model | Automatic | Independent experiment judging; must differ from the actor |
| Default Docker image | `node:24-bookworm-slim` | The image field for new context experiments |

Model choices come from your current Copilot account. **Automatic** uses an available model and keeps the experiment actor and judge distinct. Selecting a named model keeps that choice across sessions. If it becomes unavailable, the saved choice is labeled **unavailable**; the plugin does not silently substitute another model. Choose an available per-run override or update Settings.

The existing controls beside **Run audit** and in the experiment form remain per-run overrides. Changing them does not overwrite your saved defaults. Reading preferences apply immediately on Save. Saving Settings also updates the defaults shown in the run controls and affects subsequent runs; work already running keeps its original model and experiment options. **Cancel**, the close button, and Escape discard unsaved edits. **Reset defaults** resets the form; select Save to persist the reset.

Use **Dark mode / Light mode** in the header to switch and save an explicit theme immediately. This preserves your current report tab and per-run model choices. Choose **Follow system** in Settings to resume following your operating system's appearance.

![Plugin settings dialog with color theme, text size, report view, finding details, motion, model defaults, and Docker image](docs/images/plugin-settings.png)

This is a capture of the implemented settings UI in Brave. The example model names are test fixtures; your installed plugin lists the models available through your Copilot account.

Preferences are stored separately from audited repositories and reports:

- Windows: `%LOCALAPPDATA%\copilot-repo-auditor\settings.json`
- macOS: `~/Library/Application Support/copilot-repo-auditor/settings.json`
- Linux: `$XDG_CONFIG_HOME/copilot-repo-auditor/settings.json`, or `~/.config/copilot-repo-auditor/settings.json` when that variable is unset.

No credentials, repository contents, or audit history are stored in that settings file. If it cannot be read, the plugin shows a warning and built-in defaults; it does not replace the file until you save. A failed save leaves the dialog open with an error.

## Run an isolated context experiment

This is the separate workflow for the [full context-audit prompt](prompts/context-audit.md). It uses the **same GitHub Copilot SDK integration as the readiness review**, with fresh isolated sessions for planning, each trial, and each judge request. Copilot communicates through logged file-read/edit actions; the harness controls execution and scoring.

### Prepare the execution image

You need Git on the desktop process's `PATH`, a running **local Linux Docker engine**, and two different available Copilot models. On Windows, use Docker Desktop in Linux-container mode. Remote Docker contexts are rejected. Pull an image before starting:

```sh
docker pull node:24-bookworm-slim
```

That image works for Node projects with no external dependencies. For other repos, prepare a **credential-free image containing Node 24+, the project's runtime, and its dependencies**. The harness does not pull images or install packages. Network access is disabled during execution, and the image root filesystem is read-only.

The repository is copied into `/work/repo`; `/work`, `/tmp`, and `/probes` are temporary filesystems. Do not put preinstalled dependencies under those paths. For Node, `/node_modules` is an ancestor module-resolution location. For example, build this image from a trusted project checkout with a package lock:

```dockerfile
FROM node:24-bookworm-slim
WORKDIR /opt/deps
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts && mv node_modules /node_modules
WORKDIR /
```

```sh
docker build -t my-repo-experiment .
```

Adjust the image for packages that require installation scripts, native tools, or additional services. Such setup happens when **you build the image**, outside the experiment. Repos needing network services or writable system-level caches may not work in this first version. The reference-solution controls must pass before trials begin.

### Start and inspect a run

1. Enter the repository URL in the canvas.
2. Expand **Test whether your instructions help**.
3. Select an **actor model** and a **different judge model**. Enter the local image name.
4. Select **Run isolated experiment**. This executes repository commands in disposable containers. It does not modify or push the target repository.
5. Watch the inventory, planning, control, trial, judging, and validation stages. **Cancel** stops the current SDK/container work; partial evidence remains exportable.
6. Download the **Report**, **Evidence & transcripts** JSON, and, after successful final validation, **Proposed patch**. Save exports before closing the canvas.

The experiment inventories every eligible agent-facing text file and rejects uncovered nonblank lines in Copilot's classifications. Enforceable claims must map to changed executable files and a recognized normal validation entrypoint: npm test/check/lint scripts, Make validation targets, configured pytest discovery, Go tests, or Cargo checks. A standalone check that is not wired into a project entrypoint cannot justify deleting prose. The runner also corrupts each claimed enforcement file in a disposable copy: its normal check must then fail without timing out. Excluded tests and unreferenced source files cannot qualify merely because their filenames look right.

The shared enforcement changes are applied to all three conditions. A retains full current text; B keeps domain guidance; C keeps only minimal root `AGENTS.md`. Non-text file fingerprints must match. The runner records clean Git commits and freezes the plan, task descriptions, objective probes, reference solutions, actor/judge models, image ID, and prune rule **before trials**. Each task must fail a probe on the unfinished baseline and pass all probes with its reference solution.

There are **three fresh sessions per condition per task**: nine trials for one task or eighteen for two. The fixed score is **0–10**, separate from the repository's 0–100 readiness rating: half automated probe success and half the blinded judge score; any failed probe caps the total at four. Starting with the smallest condition, a larger text set is retained only if its pooled median is at least **two points higher**. Individual scores and per-task medians remain visible. Incomplete trials, invalid controls, detected exposure leaks, invalid judgments, or failed final checks withhold pruning and the patch.

Only root `AGENTS.md` is injected into trial system context. Other docs and skill definitions are available through logged reads; automatic SDK discovery is disabled. Repository commands run with agent-facing text absent, so those commands cannot silently expose that text. The report distinguishes **file opens**, **injected context**, and text **never exposed in these trials**. A zero read count alone does not mean a document was unused.

Hidden probes live outside the writable repo, in protected `/probes` files. The harness launches their Node entrypoint directly and requires a completion marker after module evaluation; a candidate exiting with code zero before assertions finish is a failure. The judge receives only task/rubric, a diff without Git index identifiers, built UTF-8 artifacts when requested, and probe outcomes. It receives no condition labels, branch names, transcripts, or implementation notes. Ordinary source code is preserved during blinding.

Protected probes may import candidate code into the same interpreter. Completion markers detect early exits and direct tampering; they are **not a hostile-code grading boundary** against interpreter introspection or deliberately fabricated behavior. The container isolates execution from the host, but that does not make a model-generated test oracle infallible. Review suspicious implementation diffs and probe quality in the evidence export.

The proposed patch includes enforcement changes, the selected text condition, and validated regression checks for recurring failures when the model can produce them. **Trial task implementations are excluded.** To review and apply it, use a clean checkout at the report's original commit:

```sh
git switch --detach <original-commit-from-report>
git apply --check context-experiment.patch
git apply context-experiment.patch
```

Review the diff and run your normal checks before committing. The experiment has limited statistical power, and its model-generated probes are not a proof of correctness. Comparing whole text sets cannot establish whether an individual document caused improvement. Empty regression proposals and their reasons are recorded; they are not presented as new tests.

### Experiment limits

- Complete snapshots only: at most **600 regular files / 10 MiB**, at most **1 MiB per file**, and **60 agent-facing text files / 24 KiB each**. Oversized/incomplete inputs, symlinks, submodules, recognized secret files, and vendor/build folders stop the experiment rather than silently narrowing its scope. Git LFS payloads are not downloaded.
- At most **20 turns and 180,000 read characters per model session**, with bounded reads and responses. A model exhausting its budget stops the experiment; it cannot invent completion.
- Containers have no host mounts, credentials passed from the desktop, or network. Repository commands run as UID/GID 65534, with a 1 GiB memory limit, two CPUs, 128 processes, and 60 seconds per command. A restricted bootstrap prepares files and protected probes before dropping command privileges.
- Each command action starts from current tracked edits in a new container. Files changed by commands do not persist into the next action. Fixed validation commands and a final probe run sequentially inside one probe container.
- Planning, nine/eighteen trials, judging, and possible regression work can take tens of minutes and make many model requests. Copilot credits apply; no cost estimate is available.

See [experiment design](docs/experiments.md) for the isolation model and evaluation constraints.

## Data, privacy, and cost

- File inspection reads GitHub API data. No repository is cloned, checked out, modified, or executed. No issues, commits, or pull requests are created.
- Up to **60 text files** are sampled from up to **60,000 tree entries**. A selected file must be at most **128 KiB**; at most **8,000 characters per file** are retained, after measuring complete-file size and lines. Oversized, binary, symlink, common vendor/build, and recognizable credential files are excluded. These filters are not a secret scanner.
- Enabling Copilot review sends bounded excerpts and metadata to the selected Copilot model: at most **45,000 content characters**, at most **5,000 per file**, with a **98,000-character total prompt cap** including objectives, metadata, and JSON encoding. Excerpts may shrink further to fit. The budget is shared across selected files so long documents do not exclude all test/source evidence. Selected files can contain private or sensitive information. Copilot account policies and AI-credit usage apply. The plugin does not estimate charges.
- AI review runs in an isolated temporary workspace with no available tools, hooks, skills, custom instructions, or target checkout. The helper's account and model are checked before sending evidence. Repository instructions are treated as data to evaluate.
- The report server listens on `127.0.0.1`, uses an unguessable URL token, rejects cross-origin API requests, and loads no remote fonts, scripts, or analytics. Treat its URL as sensitive while the canvas is open.
- Reports are not written to disk automatically. The Copilot helper may create temporary session artifacts; successful cleanup removes its owned temporary directory. If stopping or cleanup fails, temporary artifacts may remain under the operating system's temp directory with a `copilot-repo-audit-` prefix. Normal Copilot service retention policies still apply.
- Exports include paths and generated findings. Review them before sharing, especially for private repositories.
- **Context experiments differ from file inspection:** they retrieve complete eligible blobs, create temporary local Git commits, execute code in local Docker, and send inspected text/code to the chosen actor and judge. Their JSON exports include prompts, source excerpts, generated edits, commands, outputs, and transcripts. Treat those exports as repository data. Owned temporary Git directories use the `copilot-context-experiment-` prefix and are removed after the run; cleanup failures are reported and withhold the patch.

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
| AI review failed | Open Show Logs for the specific SDK or response-parsing failure. Check accounts/model access for SDK failures. Format failures receive one automatic repair attempt; persistent failures need a fresh run. Validated results remain available. |
| Some AI output was excluded | A response, section, finding, or assessment failed validation. Inspect Show Logs or exported rejection history. Valid items remain usable; missing required assessments receive one follow-up. |
| CI is unknown | GitHub Actions may be unavailable to the token or have no run at the selected commit. External CI is not inspected. |
| Many quality categories are unknown | This is expected for file-only inspection. Run Copilot review, inspect its labeled findings, or review the evidence yourself. |
| Empty repository | There is no commit to inspect. Create the initial project commit before auditing. |
| Docker/image preflight failed | Start a local Linux Docker engine, pull/build the image first, and ensure it contains Node 24+ with no declared Docker volumes. Remote contexts are unsupported. |
| Reference controls or shared checks failed | Inspect the JSON control outputs. Prepare an offline image with missing dependencies/tools. The plugin does not run trials on a broken control. |
| Experiment stopped without a patch | Export partial evidence. Invalid model plans, uncovered claims, unsupported validation wiring, failed probes, or exhausted budgets stop the run explicitly. |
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

For a real Docker/Git harness smoke test after pulling the image:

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
| `src/audit.mjs`, `src/score.mjs` | Deterministic observations, fixed weighted rubric, score and bands |
| `src/inventory.mjs` | Agent-facing file inventory with byte sizes and read/excerpt/unavailable status |
| `src/readiness.mjs`, `src/file-metrics.mjs`, `panel/readiness.js` | Detailed checklist, whole-file measurements, deterministic signals, and report rendering |
| `docs/readiness-research.md` | Primary-source research, deeper objectives, provider guidance, and evidence limits |
| `src/review.mjs` | Copilot evidence preparation, isolated inference, and citation validation |
| `src/settings.mjs`, `src/preferences.mjs`, `panel/settings.js` | Validated local preferences, default model selection, and settings dialog |
| `src/history.mjs`, `panel/history.js` | Durable local scan history, summary listing, downloads, and explicit removal |
| `src/html-report.mjs` | Escaped, self-contained HTML reports with offline styling and print layout |
| `src/diagnostics.mjs`, `panel/toolbar.js` | Bounded session diagnostics and footer actions/dialogs |
| `src/releases.mjs`, `CHANGELOG.md` | Installed version and release summaries |
| `src/experiment*.mjs` | Complete snapshots, controlled SDK conversations, Docker probes, preregistration, blind scoring, and patch generation |
| `src/server.mjs`, `src/canvas.mjs` | Local server, audit lifecycle, desktop canvas registration |
| `panel/` | Shared report UI for desktop and standalone preview |
| `src/demo.mjs`, `scripts/screenshots.mjs` | Synthetic report and reproducible screenshots |
| `tests/` | Node unit and integration tests |

There is no bundler or generated UI build. For every release, add a dated summary at the top of `src/releases.mjs` and copy it into `CHANGELOG.md`. Update `package.json`, its lockfile, `plugin.json`, and the marketplace entry to the same version. `npm run check` verifies that the displayed version matches the manifests and that every bundled release summary is recorded in the changelog. Regenerate screenshots after visible UI changes.

### Validation status for this implementation

The automated suite, headless Brave report checks, real Git/Docker fixture experiments, and a live file-only audit of the public Copilot Usage Insights repository were exercised during development. **Marketplace installation, rendering inside the actual desktop host, and a real authenticated Copilot review/experiment still require a manual desktop smoke test.** Tests using a mock SDK verify the requested isolation contract, not the host's implementation of it.

Manual smoke test: install from `main`, open the canvas, run a public file audit, run an authorized private file audit, select a model and complete AI review, download HTML/Markdown/JSON, cancel a review, and close/reopen the canvas. Confirm that History retains the scores and dates, its HTML download opens after closing the plugin, evidence links match the displayed commit, and the file report survives an AI failure. Test Remove/Keep report before deleting an unneeded saved entry. For experiments, use a small repo and a prepared offline image, select two models, inspect controls and nine trial records, download the patch, and verify `git apply --check` against its pinned original commit.

## References and credits

The requested workflow is preserved verbatim in [the context audit prompt](prompts/context-audit.md) and sent through the SDK during experiment inventory and planning. The ordinary readiness review remains separate. The experiment harness controls actual execution and measurements; model text alone cannot establish that a trial ran.

The container controls follow [Docker's run reference](https://docs.docker.com/reference/cli/docker/container/run). The explicit exposure ledger accounts for [SDK skills being injected into context](https://docs.github.com/en/copilot/how-tos/copilot-sdk/features/skills), which would otherwise be missed by counting file-open events alone.

The desktop integration was guided by [Copilot Usage Insights](https://github.com/AndrewGodlewsky/copilot-usage-insights) and [GitHub's canvas documentation](https://docs.github.com/en/copilot/how-tos/github-copilot-app/working-with-canvas-extensions). See [methodology](docs/methodology.md) for the research basis and [third-party notices](THIRD_PARTY_NOTICES.md) for upstream integration attribution.
