export const REPOSITORY_URL = 'https://github.com/AndrewGodlewsky/copilot-repo-auditor';
export const RELEASES = [
  { version: '0.9.2', date: '2026-12-06', summary: 'Invalid AI findings no longer discard valid findings and assessments in the same response. Rejected scoring and checklist items receive a targeted follow-up; reports, exports, and logs disclose excluded output while keeping citation requirements strict.' },
  { version: '0.9.1', date: '2026-12-06', summary: 'Expanded AI review logs with SDK operation timings, model and attempt metadata, response sizes, exact validation sections and rejected fields, and redacted provider errors. The log viewer now displays all exported diagnostic details.' },
  { version: '0.9.0', date: '2026-12-05', summary: 'Added a distinct checkmark header, saved light/dark/system themes, and an animated activity panel with real audit stages and elapsed time. Initial findings remain usable during AI review; reduced motion and interrupted connections are handled explicitly.' },
  { version: '0.8.0', date: '2026-12-05', summary: 'AI reviews now verify every requested assessment, retry omitted items once, and preserve validated results. Reports distinguish pending, missing, and insufficient-evidence assessments and show response counts.' },
  { version: '0.7.2', date: '2026-12-05', summary: 'Renamed the four readiness bands around AI preparation and clarified why initial file findings appear while Copilot review is still running.' },
  { version: '0.7.1', date: '2026-12-05', summary: 'Adopted the teal open-circle checkmark for the plugin icon and report header, with refreshed README screenshots.' },
  { version: '0.7.0', date: '2026-12-05', summary: 'Clarified AI development readiness across coding agents. Removed the separate Copilot-format readiness category and focused qualitative review on project alignment, avoidable context cost, trustworthy feedback, and applicable production expectations.' },
  { version: '0.6.0', date: '2026-12-05', summary: 'Added a researched 62-item readiness checklist with separate file signals and cited Copilot assessments. Reports now include whole-file instruction measurements, honest test inventory metrics, CI job and step evidence, and expanded exports.' },
  { version: '0.5.1', date: '2026-12-05', summary: 'Centered the bottom toolbar, including wrapped controls on narrow screens.' },
  { version: '0.5.0', date: '2026-12-05', summary: 'A new bottom toolbar brings settings, release notes, refresh, diagnostic logs, feedback, and a plain-language guide together. Customize text size, the starting report view, expanded findings, and motion.' },
  { version: '0.4.0', date: '2026-12-05', summary: 'Saved plugin settings for the default Copilot model, AI review, independent judge model, and local Docker image. Preferences persist across canvas sessions.' },
  { version: '0.3.0', date: '2026-12-05', summary: 'Isolated context experiments compare full, domain-only, and minimal instructions through fresh trials, blinded judging, executable checks, and a validated proposed patch.' },
  { version: '0.2.1', date: '2026-12-05', summary: 'Added an inventory of agent-facing text with byte sizes and inspection status, and preserved the full context-audit prompt for experiments.' },
  { version: '0.2.0', date: '2026-12-05', summary: 'Initial working plugin: a 0–100 agent-readiness score, weighted checks, optional Copilot review, evidence-linked findings, and Markdown and JSON exports.' },
];
export const VERSION = RELEASES[0].version;
