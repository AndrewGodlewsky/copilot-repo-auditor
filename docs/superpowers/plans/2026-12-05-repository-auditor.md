# Repository Auditor Implementation Plan

> For agentic workers: use superpowers:executing-plans to implement this plan in this worktree.

**Goal:** Deliver an installable desktop audit plugin, tested report UI, comprehensive README, and real screenshots of its synthetic demo.

**Architecture:** GitHub snapshot collector feeds deterministic checks and isolated AI review. A local token-protected server presents the report in the desktop canvas and standalone preview.

**Tech Stack:** Node 24 ES modules, built-in test runner, HTML/CSS/JS; Playwright only for development screenshots with Brave.

**Spec:** [Accepted design](../../design.md).

## Global constraints

- Read-only GitHub.com audits, pinned to a commit; no target code execution.
- Public and authorized private repositories. No credential in the browser or report.
- General readiness plus Copilot section; Ready / Needs attention / Blocked / Unknown / Not applicable.
- Bounded evidence, honest partial results, tool-free AI, safe localhost and output rendering.
- README screenshots use labeled synthetic evidence, not an invented audit of a real repository.

## Review focus

- Partial trees and file failures must not become false missing-file findings.
- Authentication failure must not masquerade as a bad readiness score.
- CI evidence must belong to the inspected commit; missing access is unknown.
- Malicious repository text or model output must not execute or escape the report.
- Cancellation and failed AI review must preserve completed inspection results.

## Tasks

1. Add failing collector/rubric tests for URL validation, pinned files, limits, partial evidence, and category conclusions. Implement `collectRepository(url, options)` and `auditSnapshot(snapshot)`. Run `node --test tests/core.test.mjs tests/github.test.mjs`.
2. Add review boundary tests for grounded citations, malicious output, and isolated session/account checks. Implement prompt generation, validation, model discovery and review lifecycle. Run `node --test tests/review.test.mjs`.
3. Add server and canvas integration tests for authorization, origins, cancellation, and result export. Implement server, canvas registration, manifest, marketplace, CLI and demo. Run `npm test`.
4. Build responsive report UI; test real form, demo, filters, exports, and narrow layout in headless Brave. Capture README images from the final UI. Write README and research/methodology sources. Run all tests and syntax/package checks.
5. Obtain one fresh whole-change review, resolve material issues, and record final validation and manual desktop limitations.

## Progress

- Planning complete. User explicitly requested building after accepting scope; proceeding without another approval round.
- Tasks 1–3 implemented with failing-then-passing tests for collector, rubric, review boundary, server, and canvas APIs.
- Task 4: report UI, README, methodology, three Brave screenshots, and development checks implemented. Live public file audit read 21 files at commit 2203811115f5d2092a29f4ea3c8344a7c8c49f2d with complete tree and no read failures.
- Task 5: fresh reviewer found vendor contamination, unsupported validation readiness, private-account mismatch, prompt sampling starvation, iframe navigation rejection, missing failure links, cleanup messaging, and Markdown parenthesis escaping. Added regressions and corrected each.
- Ruling: deterministic validation stays unknown without job execution evidence even when workflows pass; fewer confident ratings are preferable to unsupported claims.
- Ruling: use the existing linked worktree and implement directly. No additional approval pause: the user accepted the design choices and expressly requested building.
- Ruling: repository contents and reports remain memory-only except explicit exports and temporary Copilot helper artifacts. If the helper cannot stop, preserve its directory and disclose the cleanup failure instead of deleting a possibly active workspace.
- Remaining manual boundary: marketplace installation, live desktop rendering, and actual Copilot inference. Automated SDK mocks do not establish host compatibility.
- Initial automated verification: 26 Node tests passed; Brave navigation/export/input/narrow-layout checks passed and screenshots regenerated; manifest/syntax/screenshot checks passed; live public audit rechecked successfully.

## Scored overview revision (0.2.0)

- User replaced the category-only Overview with a 0–100 readiness number and bands at 25, 50, and 75; recommendations remain below the score.
- Added a fixed 18-check rubric totaling 100, structured/cited Copilot quality judgments, explicit provisional state for unassessed points, a separate Score breakdown view, and matching exports. Updated the design, README, methodology, and four screenshots.
- Added scoring tests before implementation for arithmetic, bands, unknown evidence, duplicate files/findings, grounded judgments, and export agreement.
- Fresh review identified runtime files excluded from sampling, README commands overriding placeholder scripts, and missed inline Rust tests. Added failing regression tests and corrected each.
- Final verification for this revision: 40 tests passed; Brave score/breakdown/navigation/export/input/narrow-layout checks passed; manifest, syntax, and screenshot path checks passed.
- User authorized continually pushing completed, verified changes directly to main. Fetch and preserve remote changes, use normal fast-forward pushes, and verify the remote commit after publishing.
