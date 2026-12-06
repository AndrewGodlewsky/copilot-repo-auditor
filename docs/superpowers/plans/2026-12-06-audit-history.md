# Audit History Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Save previous audit scores and dates, with standalone HTML downloads now and later.

**Architecture:** A local history store atomically publishes metadata and HTML per scan. The existing server saves terminal reports and serves protected history routes. The existing vanilla UI adds a footer dialog and HTML export link.

**Tech Stack:** Node 24 ESM, native filesystem and HTTP APIs, vanilla HTML/CSS/JavaScript, existing headless Brave tests. No new runtime dependencies.

**Spec:** [Audit history design](../specs/2026-12-06-audit-history-design.md)

## Global constraints

- Keep reports local to this device; preserve read-only audit behavior and current session work.
- Save one entry per real audit that produces evidence; distinguish provisional, failed, cancelled and completed reviews.
- Reports open offline without scripts or external assets; repository content must remain escaped.
- Never silently prune old reports. Protect history routes with the existing capability and same-origin checks.
- Keep tests isolated from real user history. Use headless Brave only for browser verification.

## Review focus

- Concurrent canvas instances must not overwrite another scan's history.
- Disk failures must preserve the live report and expose actionable diagnostics.
- Incomplete AI reviews must never look like fully assessed reports.
- Malformed history entries must not prevent valid entries from being listed.
- Removal must target only the selected saved report; downloads must remain available after restart.

## Task 1: HTML report and local store

- [x] Add `htmlReport(report)` in `src/html-report.mjs`, covering the full report with embedded styles and safe text/links. Add export tests for content parity, partial states, and malicious fields.
- [x] Add `createHistoryStore(directory)` in `src/history.mjs`: `save(report)`, `list()`, `read(id)`, `remove(id)`. Save metadata and HTML in a temporary directory and atomically rename it. Add restart, concurrent-save, corrupt-record, safe-ID and deletion tests in `tests/history.test.mjs`.
- [x] Run `node --test tests/html-report.test.mjs tests/history.test.mjs` and fix failures.

## Task 2: Server and history UI

- [x] Inject the history store into `src/server.mjs`; save final/partial reports once; expose history listing/download/removal and current HTML export. Add diagnostics and a visible save warning. Use isolated history stores in all tests and screenshots.
- [x] Add `panel/history.js`, dialog styles/markup, footer History, current Download HTML, and state updates. Keep existing refresh/tab behavior intact.
- [x] Test persistence through a fresh server, current/history HTML equality, cancellation, no demos, write failures and same-origin protection in `tests/history-server.test.mjs`.
- [x] Extend `scripts/screenshots.mjs` to exercise history, HTML downloads opened offline, safe content, removal and mobile layout; capture the history and standalone report.

## Task 3: Documentation and release

- [x] Update README installation/use/storage/privacy notes, screenshots, changelog, release popup and all version manifests.
- [x] Run native tests, Brave UI checks, `npm run check` and `git diff --check`.
- [x] Get a fresh read-only code review, resolve findings, commit, push to main, and verify CI on Windows/macOS/Linux.
