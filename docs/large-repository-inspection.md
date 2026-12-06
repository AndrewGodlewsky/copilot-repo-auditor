# Inspecting larger repositories

Research checked December 6, 2026 against version 0.11.1, commit `9d09ff4`. This note explains the collection limits for maintainers of the owner-facing, read-only audit. Recommendations below are product choices, not GitHub requirements.

The 60-file limit is an application budget. Offer **Standard: up to 60 files** and **Deep: up to 180 files**, improve sampling across modules, and keep AI review separately bounded to **at most 60 representative files and 45,000 content characters**. Deep can improve file observations without implying that the AI read every collected file or the whole repository. These caps are practical starting points; no measured latency or assessment-quality evidence establishes them as optimal.

## What version 0.11.1 did

Version 0.12.0 implements Standard/Deep collection, category and folder rotation with unused-slot backfilling, an independent AI sample, a 100,000-entry application tree cap, explicit coverage, and stopping queued reads on access/rate-limit errors. The table and diagnosis below record the pre-change behavior at `9d09ff4`.

| Stage | Current application limit | Consequence |
| --- | --- | --- |
| Tree inventory | First 60,000 entries, including directories | Paths beyond the slice are unavailable; `treeComplete` becomes false. |
| File collection | Up to 60 selected files | The inventory can describe many more files than the collector reads. |
| Individual file | At most 128 KiB; retain its first 8,000 characters | Full-file metrics are computed before excerpting; retained content can omit relevant sections. |
| AI input | 45,000 content characters; complete prompt at most 98,000 characters | Root instructions receive priority; other excerpts share the remaining budget and may be shortened again. |

Sources: [`LIMITS`, `chooseFiles`, and `collectRepository`](../src/github.mjs), [`prepareReview`](../src/review.mjs).

The category quotas sum to 60. Raising only `LIMITS.files` therefore cannot collect more files. Unused category slots are not redistributed. Within each category, shallow paths and alphabetical order win; one module can occupy the sample before another is considered. Source candidates must start with root `src/` or `lib/`, so `packages/api/src/server.ts` does not qualify as a source sample. Nested manifests, instruction files, and recognized tests can still qualify through their own patterns. These are selection-policy gaps, not evidence that a monorepo lacks source or tests. [`chooseFiles`](../src/github.mjs).

`prepareReview` currently iterates over every collected file; its effective 60-file maximum comes from collection. Feeding it 180 files unchanged would divide the same character budget across more excerpts. An independent AI file cap and representative selection are needed before expanding collection. [`prepareReview`](../src/review.mjs).

## GitHub's actual limits

| API behavior | Documented constraint | Implication here |
| --- | --- | --- |
| Recursive Git tree | At most 100,000 entries and 7 MB; response can be `truncated` | Raising the application's 60,000-entry limit cannot guarantee a complete inventory. GitHub recommends fetching non-recursive subtrees when more entries are needed. [Git trees](https://docs.github.com/en/rest/git/trees#get-a-tree). |
| Contents directory listing | At most 1,000 files per directory | The collector uses the tree for inventory and requests individual file paths, so this is not its selected-file limit. [Repository contents](https://docs.github.com/en/rest/repos/contents#get-repository-content). |
| Contents file response | All features through 1 MB; 1–100 MB requires supported custom media types; above 100 MB unsupported | The application's 128 KiB ceiling is deliberately smaller. [Repository contents](https://docs.github.com/en/rest/repos/contents#get-repository-content). |
| Primary request allowance | Anonymous: 60 requests/hour per originating IP. Typical authenticated user: 5,000/hour, shared with other activity | Authentication makes a larger sample feasible; it does not guarantee available allowance. [REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). |
| Secondary limits | 100 concurrent requests across REST/GraphQL; 900 REST points/minute; most GETs cost one point; other resource limits also apply | Four workers do not guarantee protection from throttling. These limits may change. [REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#about-secondary-rate-limits). |

From the collector's request structure, a full sample of N files costs N + 4 to N + 7 requests: metadata, commit, tree, Actions runs, and up to three job requests, excluding account-identity checks. Thus 60 files require 64–67 requests and 180 require 184–187. A full Standard audit already exceeds a fresh anonymous hourly allowance. This is a calculation from [`collectRepository`](../src/github.mjs), not an observed timing benchmark.

## Recommended scope

1. **Make collection depth explicit.** Keep Standard as the default and offer Deep for authenticated inspection. Reduce work when allowance is constrained and explain incomplete collection. Do not silently increase the default solely because a tree is large: request cost and latency grow, while assessment benefit remains unmeasured.
2. **Choose across categories and modules.** Preserve root instructions and project-level manifests, reserve category slots, then rotate deterministically among package or service directories. Recognize nested source directories. Reuse unused slots rather than leaving budget idle. Apply the same fairness policy when selecting the AI subset from collected files.
3. **Keep the evidence boundaries visible.** Report inventory completeness, files selected/read/skipped, collection mode, files sent to AI, and actual excerpt characters separately. “Deep: 180 files collected; AI reviewed excerpts from 60” is meaningful. A deeper sample still cannot establish executed test counts, historical flakiness, or other uncollected evidence.
4. **Preserve bounded review and citation checks.** Keep the 45,000-character content allocation and complete-prompt ceiling. Prioritize root instructions without removing test/source representation. Validate citations against only the excerpts actually sent, and explicitly identify omitted files.
5. **Handle throttling as a collection condition.** GitHub recommends serial requests and a queue. On throttling, honor `retry-after` or the reset time; otherwise wait at least one minute and use bounded backoff. A short interactive audit can stop with partial evidence instead of waiting. [GitHub API best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#handle-rate-limit-errors-appropriately). The current collector discards request-error distinctions and continues other file requests; preserve rate-limit information before increasing traffic. [`createGitHubRequest` and `collectRepository`](../src/github.mjs).
6. **Treat full tree traversal as separate work.** For now, distinguish GitHub truncation from the application's own entry cap and retain partial-inventory warnings. A future non-recursive subtree walk needs its own request, entry, and time budgets. Increasing the file sample alone cannot recover undiscovered paths.

Beyond 180 files is technically possible for an authenticated account with sufficient allowance, but it should follow measurements of request duration, useful evidence gained, and module representation. Better sampling addresses the known selection bias first. No repository code, setup command, or test needs to run to implement these collection changes.

## Verification limits

The findings above come from reading the collector/review source and current GitHub documentation. No large live repository audit or latency benchmark was run. The numerical presets and selection algorithm are recommendations; reduced uncertainty or better AI judgments are not established outcomes.
