# Context Experiments Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Run the owner's context audit prompt through the Copilot SDK and produce measured, isolated A/B/C results plus a proposed patch.

**Architecture:** A bounded experiment harness controls repository files, SDK conversations, offline Docker probes, and result grading. The existing server exposes a separate workflow; the report and exports retain empirical evidence and uncertainty.

**Tech Stack:** Node 24 built-ins, host-supplied GitHub Copilot SDK, Git, Docker, existing vanilla UI.

**Spec:** [Context experiments](../../experiments.md)

## Global constraints

- Three fresh replicates per condition per task; one or two tasks; distinct actor and judge models.
- Fixed preregistered two-point median improvement threshold, no pruning on incomplete evidence.
- No target code on host; offline containers, no mounts or credentials; proposed patch only.
- Existing audit remains read-only; publish verified development milestones to main.

## Review focus

- Adversarial paths and process arguments must not escape owned temporary directories or invoke host commands.
- Incomplete snapshots and missing dependencies must not masquerade as successful experiments.
- Different conditions must not differ in executable code or probes before trials.
- The judge must not see transcripts, condition labels, branch names, or commit IDs.
- Cancellation must stop containers and SDK clients, preserve partial results, and suppress pruning.

### Task 1: Isolated execution and immutable experiment data

Files: `src/experiment-files.mjs`, `src/experiment-sandbox.mjs`, related tests.

- [ ] Test path validation, complete text collection, immutable condition code, container flags, timeout and cleanup.
- [ ] Implement pinned file loading and Git commits/diffs in owned temp dirs.
- [ ] Implement bounded offline Docker command execution and artifact capture.
- [ ] Verify and push the engine milestone.

### Task 2: SDK experiment protocol and evaluation

Files: `src/review.mjs`, `src/experiment.mjs`, `src/experiment-protocol.mjs`, related tests.

- [ ] Test full prompt forwarding, per-file claim coverage, fresh sessions, preregistration before trials, probe gating, blinding, median selection, and incomplete-run behavior.
- [ ] Extend the isolated SDK callback without enabling built-in tools or discovery.
- [ ] Implement inventory, enforcement preparation, fixed task/probe plan, bounded actor action loop, separate judging, and validated patch export.
- [ ] Verify and push the workflow milestone.

### Task 3: Desktop workflow, reports, and documentation

Files: `src/server.mjs`, `panel/`, `src/export.mjs`, `README.md`, screenshots, tests.

- [ ] Test experiment endpoints, model constraints, cancellation, exports, and ordinary audit preservation.
- [ ] Add separate experiment controls, scorecard, transcript export, and patch download.
- [ ] Document setup, cost, limitations, interpretation, and screenshots.
- [ ] Run suite, checks, headless Brave, local container smoke test if available, and independent code review; fix findings and push.
