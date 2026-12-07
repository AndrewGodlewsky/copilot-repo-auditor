# Repository Auditor — Agent Instructions

## Mandatory Version Bump on Every Push to `main`

**Every push to `main` MUST bump the plugin version.** GitHub Copilot Desktop's marketplace updater compares `.github/plugin/marketplace.json` on `main` against the installed version; if the version does not increase, users cannot receive updates.

Update **all 6** synchronized locations together (enforced by `npm run check`):
1. `package.json` (`version`)
2. `package-lock.json` (both top-level `version` and `packages[""].version`)
3. `plugin.json` (`version`)
4. `.github/plugin/marketplace.json` (`plugins[0].version`)
5. `src/releases.mjs` (prepend new entry to `RELEASES`; `VERSION` reads `RELEASES[0].version`)
6. `CHANGELOG.md` (add `## <version> — YYYY-MM-DD` section containing the exact `summary` string from `src/releases.mjs`)

Use semantic versioning: patch (`0.14.x`) for bug fixes, minor (`0.x.0`) for new features or UX changes.

## Core Invariants

- **Zero runtime npm dependencies**: Production code (`src/`, `panel/`, `com.github.copilot/`, `scripts/audit.mjs`) uses only Node.js built-ins (`node:*`) and the host Copilot SDK when running inside Copilot Desktop. `devDependencies` (such as `playwright`) are test-only.
- **Strictly read-only audits**: Never clone into mutable state, never run repository code/scripts/installers, and never modify audited repositories.
- **Cross-provider structured-output JSON schema (`src/review-schema.mjs`)**: Keep `reviewSchema()` strictly inside the subset supported by Anthropic (`output_config.format.schema`), OpenAI (`strict: true`), and Gemini:
  - Never add `maxItems`, `minItems`, or optional properties (every property in `properties` must appear in `required` with `additionalProperties: false`).
  - Omit unrequested top-level sections (`readinessChecks` when `checklistIds` is empty, `findings` on `followup`, etc.) and avoid overlapping `anyOf` prefixes so Anthropic's compiled grammar stays small.
  - Keep the plain-JSON fallback in `src/review-session.mjs` matching `output_config.format.schema` and compiled-grammar-too-large rejections; client-side validation in `src/review.mjs` remains authoritative.

## Architecture Overview

- `com.github.copilot/extensions/repo-auditor/extension.mjs` — Copilot Desktop canvas & chat tool entrypoint
- `src/server.mjs`, `src/audit-runner.mjs` — local loopback HTTP server, SSE/polling state, run orchestration
- `src/github.mjs`, `src/local-collector.mjs` — read-only GitHub API (GraphQL + REST) and local Git collectors
- `src/capabilities.mjs`, `src/capabilities/source-text.mjs`, `src/score.mjs`, `src/risks.mjs`, `src/audit.mjs` — deterministic evidence extraction and 100-point rubric scoring
- `src/review.mjs`, `src/review-schema.mjs`, `src/review-session.mjs`, `src/secrets.mjs` — isolated Copilot SDK review, secret redaction, prompt construction, and strict citation validation
- `src/history.mjs`, `src/settings.mjs`, `src/preferences.mjs`, `src/diagnostics.mjs` — local persistence and redacted diagnostics
- `panel/` — zero-build ES module frontend (`app.js`, `dom.js`, `theme.js`, multi-line CSS)

## Verification Commands

Run before every push to `main`:
```sh
npm test                  # 219+ unit/integration tests
npm run check             # Manifest versions, lockfile, syntax, markdown links, orphan images
npm run evaluate:scoring  # Rubric drift & policy scenario checks (--check)
npm run test:ui           # Playwright UI E2E tests (desktop + 390px mobile)
```
