# Repository Auditor for GitHub Copilot

Give Repository Auditor a GitHub repository URL and get an agent-readiness score from **0 to 100**, with an evidence-linked explanation of how prepared the project is for coding agents. Find unclear instructions, missing setup guidance, weak feedback loops, and useful improvements before delegating work.

The plugin opens inside **GitHub Copilot desktop**. It combines repeatable file and CI checks with an optional Copilot review of instruction quality and sampled tests. It reads public repositories and private repositories your GitHub account can access. **It never installs dependencies or executes code from the audited repository.**

## What you get

- Six areas: agent instructions, project context, development setup, tests and feedback, change guidance, and Copilot readiness.
- A high-level Overview with one **0–100 score**, a readiness band, and the top recommended next steps.
- A **Score breakdown** showing 18 weighted checks, earned points, explanations, and evidence. Detailed category observations remain available alongside the score.
- Prioritized improvements, explanations, and source links pinned to the inspected commit.
- Clearly labeled Copilot judgments alongside file observations. Having `AGENTS.md` is not treated as proof of good instructions.
- Inspection limits showing incomplete trees, unreadable files, sampling, and unavailable CI evidence.
- An exported inventory of discovered agent-facing Markdown, instruction/rule files, and skills, with Git byte sizes and inspection status. Inventory presence is not evidence that an agent opened or used a file.
- Downloadable Markdown and JSON reports. The working report stays in memory until you export it.

## Screenshots

These are actual captures of the implemented report UI in headless Brave. They use the bundled **synthetic demo**, including illustrative Copilot findings; they are not claimed results for a real repository. The standalone preview uses the same HTML, CSS, JavaScript, and report server as the desktop canvas. Copilot's surrounding desktop chrome is not shown.

### Audit overview

![High-level audit overview with a single agent-readiness score, four bands, and recommended next steps](docs/images/audit-overview.png)

<details>
<summary>Score breakdown: every check, weight, and explanation</summary>

![Weighted agent-readiness checks with earned points, assessment status, and source evidence](docs/images/audit-score.png)

</details>

### Findings and source evidence

![Test feedback findings showing file observations separately from Copilot assessments, next steps, and source evidence](docs/images/audit-findings.png)

<details>
<summary>Narrow layout</summary>

![Repository audit report at a 390-pixel viewport](docs/images/audit-mobile.png)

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
4. Read the score, band, and **Recommended next steps** in Overview. Open **Score breakdown** to see exactly where points came from, or **Findings** for detailed recommendations and evidence. Source links point to the exact commit and line.
5. Read **Inspection limits** before treating an unknown observation as a missing capability.
6. Select **Export Markdown** or **JSON** to save a report. Exports include the score, band, all weighted checks, repository, commit, capture time, rubric version, observations, review status, and limitations.

**Cancel** stops the active operation. If file inspection has finished, cancelling or failing AI review preserves that file report. Starting another audit replaces the previous in-memory report, so export first if you want to keep it. Closing the canvas stops its server and discards the report. **Explore demo report** loads synthetic results without accessing GitHub or calling a model.

Only `https://github.com/owner/repository` root URLs are accepted. `.git` and a trailing slash are allowed. Branch URLs, pull request URLs, enterprise hosts, credentials, query strings, and fragments are not supported in this version.

## Understand the report

### Overall readiness score

| Score | Band | Meaning |
| --- | --- | --- |
| 0–24 | Poorly prepared | Little evidence of the guidance and feedback agents need to succeed. |
| 25–49 | Basics in place | Some foundations are present, with important preparation still missing. |
| 50–74 | Prepared for non-production work | A useful foundation for agent-assisted experiments and non-production changes. |
| 75–100 | Well prepared for agents | Strong guidance and feedback support effective agent work. |

Boundary scores 25, 50, and 75 enter the next band. This is a preparation rubric, not a probability of agent success or approval to deploy to production.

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

### Detailed category observations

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

## Data, privacy, and cost

- File inspection reads GitHub API data. No repository is cloned, checked out, modified, or executed. No issues, commits, or pull requests are created.
- Up to **40 text files** are sampled from up to **60,000 tree entries**. A selected file must be at most **128 KiB**; at most **8,000 characters per file** are retained. Oversized, binary, symlink, common vendor/build, and recognizable credential files are excluded. These filters are not a secret scanner.
- Enabling Copilot review sends bounded excerpts and metadata to the selected Copilot model: up to **60,000 content characters**, at most **5,000 per file**. The budget is shared across selected files so long documents do not exclude all test/source evidence. Selected files can contain private or sensitive information. Copilot account policies and AI-credit usage apply. The plugin does not estimate charges.
- AI review runs in an isolated temporary workspace with no available tools, hooks, skills, custom instructions, or target checkout. The helper's account and model are checked before sending evidence. Repository instructions are treated as data to evaluate.
- The report server listens on `127.0.0.1`, uses an unguessable URL token, rejects cross-origin API requests, and loads no remote fonts, scripts, or analytics. Treat its URL as sensitive while the canvas is open.
- Reports are not written to disk automatically. The Copilot helper may create temporary session artifacts; successful cleanup removes its owned temporary directory. If stopping or cleanup fails, temporary artifacts may remain under the operating system's temp directory with a `copilot-repo-audit-` prefix. Normal Copilot service retention policies still apply.
- Exports include paths and generated findings. Review them before sharing, especially for private repositories.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| Plugin does not appear | Confirm the marketplace branch includes the plugin manifest and marketplace file. Use the exact identifier above, enable it, and start a new session. |
| Canvas is blank or lost its connection | Close it and reopen it. If needed, fully restart Copilot desktop and verify that the app supports canvas extensions. |
| Repository not found | Check spelling and use the repository root URL. For private repos, check `gh auth status --hostname github.com`, repository permissions, and organization SSO. GitHub can return 404 for inaccessible private repos. |
| API rate limit or access denied | Authenticate GitHub CLI for higher public limits, verify account access, and retry after the limit resets. |
| No models available | Check Copilot sign-in and model policy/access, then reopen the canvas. File inspection remains available. |
| AI review failed | Check matching desktop/GitHub CLI accounts, available model, and current desktop version. Invalid citations or unsupported response shapes are also rejected. Keep the preserved file report or rerun. |
| CI is unknown | GitHub Actions may be unavailable to the token or have no run at the selected commit. External CI is not inspected. |
| Many quality categories are unknown | This is expected for file-only inspection. Run Copilot review, inspect its labeled findings, or review the evidence yourself. |
| Empty repository | There is no commit to inspect. Create the initial project commit before auditing. |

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

Tests cover URL restrictions, pinned snapshot collection, exclusion rules, incomplete discovery, ratings, review citations and account isolation, server protections, cancellation, and canvas registration. The check command verifies entry points, manifest version alignment, JavaScript syntax, and README screenshot paths.

To run the UI checks and regenerate screenshots:

```sh
npm ci
npm run screenshots
```

Playwright is a development-only dependency. The screenshot script explicitly launches **headless Brave**, using the usual Windows executable path. On another machine, set `BRAVE_PATH` to the Brave executable. It fails if Brave is unavailable rather than silently selecting a different browser. It verifies report navigation, export, invalid input, browser errors, and the narrow layout before saving images under `docs/images/`.

| Location | Responsibility |
| --- | --- |
| `plugin.json`, `.github/plugin/marketplace.json` | Plugin identity and marketplace installation |
| `com.github.copilot/extensions/repo-auditor/extension.mjs` | Desktop SDK entry point |
| `src/github.mjs` | GitHub authentication, immutable snapshots, bounded evidence collection |
| `src/audit.mjs`, `src/score.mjs` | Deterministic observations, fixed weighted rubric, score and bands |
| `src/inventory.mjs` | Agent-facing file inventory with byte sizes and read/excerpt/unavailable status |
| `src/review.mjs` | Copilot evidence preparation, isolated inference, and citation validation |
| `src/server.mjs`, `src/canvas.mjs` | Local server, audit lifecycle, desktop canvas registration |
| `panel/` | Shared report UI for desktop and standalone preview |
| `src/demo.mjs`, `scripts/screenshots.mjs` | Synthetic report and reproducible screenshots |
| `tests/` | Node unit and integration tests |

There is no bundler or generated UI build. When releasing, keep the versions in `package.json`, `plugin.json`, and the marketplace entry aligned and regenerate screenshots after visible UI changes.

### Validation status for this implementation

The automated suite, headless Brave report checks, and a live file-only audit of the public Copilot Usage Insights repository were exercised during development. **Marketplace installation, rendering inside the actual desktop host, and a real authenticated Copilot inference request still require a manual desktop smoke test.** Tests using a mock SDK verify the requested isolation contract, not the host's implementation of it.

Manual smoke test: install from `main`, open the canvas, run a public file audit, run an authorized private file audit, select a model and complete AI review, export both formats, cancel a review, and close/reopen the canvas. Confirm that evidence links match the displayed commit and that the file report survives an AI failure.

## References and credits

The requested context-reduction and blinded-evaluation workflow is preserved in [the context audit prompt](prompts/context-audit.md). It is not automatically sent by the read-only readiness audit: executing that workflow requires a separate mode with repository edits, test execution, controlled trials, and a judge. The current SDK review only analyzes supplied evidence and must not claim those experiments were performed.

The desktop integration was guided by [Copilot Usage Insights](https://github.com/AndrewGodlewsky/copilot-usage-insights) and [GitHub's canvas documentation](https://docs.github.com/en/copilot/how-tos/github-copilot-app/working-with-canvas-extensions). See [methodology](docs/methodology.md) for the research basis and [third-party notices](THIRD_PARTY_NOTICES.md) for upstream integration attribution.
