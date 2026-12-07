# AI response failure and recovery

## What the December 6 logs establish

The reported 0.9.3 run finished SDK generation in 93,471 ms, inside its 180,000 ms deadline, and returned 34,548 characters. Cleanup succeeded. The subsequent `REVIEW_STRUCTURE` error identified `findings` during local response validation. The page reloaded during generation, but the backend request continued to completion.

The old validator used the same error for a missing findings field, a non-array value, and an array longer than 12. Those logs cannot distinguish which occurred. They establish a response-validation failure, not an authentication error or generation timeout. The raw response was not logged, so its precise contents cannot be reconstructed.

## Why earlier fixes did not cover it

Version 0.9.2 recovered from invalid individual items, including bad citations. Outer checks still threw before any assessments were applied when the summary or findings container was invalid. Scoring and checklist containers had similar fatal checks. The server only requested missing answers after successful parsing, so these exceptions also bypassed the automatic follow-up.

The request relied on prose to describe its JSON shape. Its example placed optional findings before required assessments, despite asking the model to prioritize assessments. This increased exposure to format drift; it does not prove why this particular model response differed.

## Changes in 0.10.1

- Request the shape through the Copilot SDK's per-message `responseSchema`, as the Usage Insights integration does. Both schema and prompt place assessments before findings. Schema guidance does not replace citation, ID, status, or coverage validation.
- Validate sections independently. Optional summary/findings errors cannot discard valid scoring or checklist answers. Malformed required arrays remain unanswered while valid neighboring sections are retained.
- Consider at most 12 findings and 128 entries per assessment array. Extra findings are disclosed, not fatal. Unknown IDs cannot earn points. All occurrences of a duplicate criterion are rejected, including a duplicate beyond the processing limit.
- Use one shared repair allowance for unreadable responses and missing assessments. There are at most two review attempts. A follow-up requests only missing IDs from the same pinned snapshot, without overwriting validated answers or accepting extra findings.
- If structured output is explicitly unsupported, allow one plain-JSON fallback within that attempt's existing generation deadline. A late rejection after timeout or cancellation cannot start another request, and fallback receives only the remaining time. Other SDK failures are not automatically retried. This capability fallback is separate from the single assessment-repair allowance and is logged.
- Record section type, count, and limit without recording model content. Preserve exclusions in the UI, HTML, Markdown, JSON, and saved history. Missing item indexes are displayed as section errors.

Report schema 7 permits section/response exclusions without an item index and adds safe shape metadata. Scoring weights, evidence requirements, and the definition of a complete review are unchanged: all six scoring and 62 checklist items must have valid answers. An explicit insufficient-evidence answer still earns no points.

## Changes in 0.11.1

The reported 0.11.0 run completed all six scoring and 62 checklist responses. Four checklist items initially lacked acceptable citations, then received valid answers on the follow-up. The banner incorrectly emphasized historical exclusions after recovery. Recovery status now requires a later successful response; new invalid follow-up items and excluded optional findings remain unresolved. Logs retain all warnings and report separate historical, new, recovered, and unresolved counts.

The remaining three unassessed points came from file inspection, not a missing AI answer. At commit `89488aaa74a26edc1a55adf5df670e388b58ffa9` of `AndrewGodlewsky/rising-repos-site`, `AGENTS.md` lines 96–97 explain that a custom Python command runs lint, formatting, and tests. The command detector did not recognize the wrapper, and the AI excerpt ended before that explanation. Root instruction excerpts now receive priority within the existing total evidence budget. An unresolved lint/type-check command is included as an additional AI criterion, using the same fixed three points and citation validation. Known file-check results remain protected.

The overview separates missing AI answers from insufficient evidence. Terminal logs identify each still-unassessed scoring criterion and its source. Completion means all requested answers arrived; it does not mean all answers found enough evidence to earn points.

## Private-repository identity failure in 0.13.0

The reported runs read 40 and 60 files successfully, then failed within one millisecond at `sdk-auth` with `REVIEW_IDENTITY`. Neither reached helper startup or generation. This establishes an identity-preflight failure, not a response-validation, context-size, or organization file-access error. The old logs did not retain the compared identity shape, so they cannot independently prove which mismatch occurred.

The collector records `host: github.com`; the SDK's `SessionAuthStatus.host` contract is an authentication host URL. The locally installed SDK runtime 1.0.119-3 declares this in `generated/rpc.d.ts`. Our regression reproduced the exact error using the same authenticated username with SDK host `https://github.com`. The old literal string comparison treated equivalent origins as different accounts. Earlier fixtures used a hostname on both sides, so they missed the integration mismatch. The [SDK authentication documentation](https://docs.github.com/en/copilot/how-tos/copilot-sdk/auth/authenticate) describes the signed-in-user authentication flow; the host-format detail was verified in the installed declarations.

Version **0.13.1** canonicalizes only hostname/HTTPS-origin representations. Host case, a trailing root slash, and default HTTPS port are equivalent. It rejects insecure schemes and URL credentials, paths, queries, and fragments; other hosts and nondefault ports stay distinct. Missing usernames, unauthenticated identities, different usernames, and mid-run account changes still stop review before generation. The organization's repository owner is never substituted for the collecting user's identity.

Collection records a privacy-preserving before/after comparison. SDK checks record verified comparisons or attach structured comparison details to `REVIEW_IDENTITY` errors. Diagnostics retain only match booleans, field-presence states, host-format categories, and allowlisted reasons; no usernames, raw host values, or tokens. This distinguishes a format problem from missing identity data or a real account mismatch. The UI includes actionable recovery instructions, and files/partial scores remain available after a failure.

Tests cover the full mocked collection-to-SDK path for an organization-owned private repository, host normalization, mismatched users and hosts, invalid identity shapes, helper differences, changes before generation, cleanup, and diagnostic redaction. The reported organization was not accessed and no live model request was made; rerun in a new installed session to verify the real account environment.

## Verification and limits

Regression fixtures reproduce every findings shape covered by the old error, malformed neighboring sections, duplicate/extra IDs, excessive arrays, unreadable first and second responses, and recovery without overwriting prior answers. SDK fixtures verify schema forwarding, the explicit capability fallback, cleanup, identity checks, and no fallback for authentication, timeout, or ordinary provider failures. Export tests cover section-level diagnostics.

These checks cannot guarantee provider availability or perfect model judgments. A response that cannot be parsed is never guessed or silently repaired. Repeated failures remain visible with any validated partial results preserved. Live desktop/model behavior still needs verification in the installed Copilot runtime.

## References

- [Copilot SDK structured-output contract](https://github.com/github/copilot-sdk/blob/main/nodejs/README.md#structured-output-preview): schemas belong to individual requests; runtime/provider support varies, and failures can still prevent a result.
- [Usage Insights integration](https://github.com/AndrewGodlewsky/copilot-usage-insights): the local `src/node/ai-review.mjs` example supplies `responseSchema` to `session.sendAndWait` for analysis.
