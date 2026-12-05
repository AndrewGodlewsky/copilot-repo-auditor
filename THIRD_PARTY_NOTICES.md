# Third-party notices

The desktop canvas and isolated review SDK integration were developed using the public [Copilot Usage Insights](https://github.com/AndrewGodlewsky/copilot-usage-insights) implementation as a reference. Its isolated review adapter is itself adapted from [Copilot Enhance Prompt](https://github.com/AndrewGodlewsky/copilot-enhance-prompt). The API configuration patterns used in `src/canvas.mjs` and `src/review.mjs` follow those integrations.

The upstream MIT notices are retained in [Usage Insights license](licenses/usage-insights-LICENSE) and [Enhance Prompt license](licenses/enhance-prompt-LICENSE).

Playwright is a development dependency distributed under Apache-2.0; its installed package includes its license. No Playwright code is loaded by the desktop plugin.
