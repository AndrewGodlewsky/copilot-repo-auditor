# Saved audit history and HTML reports

Repository owners need to revisit past scans, compare their scores and dates, and download a report later. Add this to the existing local Copilot desktop plugin without new runtime dependencies.

History lives beside the plugin settings on this device. Each real audit that produces a report saves one separate entry when it finishes, including failed or cancelled AI reviews with their validated evidence. Repeated scans are separate entries. Demo reports and experiments are excluded. Failures before a report exists do not produce a history score. Older closed sessions cannot be recovered retroactively.

Use one directory per saved scan, with small JSON metadata and a standalone HTML file, published together by renaming a temporary directory. This keeps listing inexpensive and preserves the exact exported report through future plugin versions. Browser storage would be tied to ephemeral canvas origins; a shared JSON index would require cross-session locking. Local files fit the existing settings architecture. Records remain until the user removes them; no automatic age or count deletion.

Add History to the centered footer. Its dialog lists the repository, commit, score, provisional status, scan date, and AI review status, newest first. Each row offers Download HTML and an explicit two-step Remove action. It refreshes when opened and after the current audit is saved. A failed save stays visible in the app and logs; it must not discard the current report.

Add Download HTML beside the current report's Markdown and JSON exports. The file includes the score, recommendations, weighted breakdown, findings, readiness checklist, measurements, context inventory, review status and exclusions, and inspection limits. It opens offline with embedded styling, native section links, no scripts, and no external assets. Escape every repository/model field and allow only existing safe GitHub evidence URLs. Clearly label demos and unfinished/provisional reports. The history download serves the saved HTML unchanged.

Keep the existing read-only audit and separate experiment workflow. No cloud sync, automatic re-audits, or new AI calls. Store no raw prompts, sampled source contents, or credentials in history. Reports can still contain private repository names, paths, and findings; explain local storage and deletion in the README.

Verify restart persistence, repeat scans, partial reports, concurrent saves, corrupt records, safe IDs, write failures, HTML escaping and offline loading. Use the existing headless Brave screenshot harness for the new UI, current/history downloads, deletion, and narrow layouts. Update README screenshots and release notes, review the change, and push verified work to main as already requested.
