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

## Verification and limits

Regression fixtures reproduce every findings shape covered by the old error, malformed neighboring sections, duplicate/extra IDs, excessive arrays, unreadable first and second responses, and recovery without overwriting prior answers. SDK fixtures verify schema forwarding, the explicit capability fallback, cleanup, identity checks, and no fallback for authentication, timeout, or ordinary provider failures. Export tests cover section-level diagnostics.

These checks cannot guarantee provider availability or perfect model judgments. A response that cannot be parsed is never guessed or silently repaired. Repeated failures remain visible with any validated partial results preserved. Live desktop/model behavior still needs verification in the installed Copilot runtime.

## References

- [Copilot SDK structured-output contract](https://github.com/github/copilot-sdk/blob/main/nodejs/README.md#structured-output-preview): schemas belong to individual requests; runtime/provider support varies, and failures can still prevent a result.
- [Usage Insights integration](https://github.com/AndrewGodlewsky/copilot-usage-insights): the local `src/node/ai-review.mjs` example supplies `responseSchema` to `session.sendAndWait` for analysis.
