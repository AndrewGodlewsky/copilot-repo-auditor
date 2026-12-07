export const patterns = {
  instructions: /(^|\/)(AGENTS\.md|CLAUDE\.md|GEMINI\.md|CODEX\.md|copilot-instructions\.md|SKILL\.md|\.cursorrules|\.windsurfrules|\.clinerules)$|(^|\/)(\.github\/instructions\/.*\.instructions\.md|\.cursor\/rules\/.*\.(?:md|mdc)|\.claude\/rules\/.*\.md|\.roo\/rules\/[^/]+)$/i,
  readme: /(^|\/)README(?:\.(?:md|mdx|markdown|rst|txt|adoc))?$/i,
  binaryAsset: /\.(?:png|jpe?g|gif|webp|ico|bmp|svg|pdf|woff2?|ttf|eot|otf|mp4|webm|mp3|wav|zip|tar|gz|bz2|xz|7z|jar|war|exe|dll|so|dylib|wasm|pyc|class)$/i,
  context: /(^|\/)(README|CONTRIBUTING|ARCHITECTURE|GLOSSARY)(?:\.(?:md|mdx|markdown|rst|txt|adoc))?$|(^|\/)docs\/.*\.md$/i,
  manifest: /(^|\/)(package\.json|pyproject\.toml|requirements[^/]*\.txt|Cargo\.toml|go\.mod|pom\.xml|build\.gradle(?:\.kts)?|[^/]+\.csproj|[^/]+\.sln|Gemfile|composer\.json|mix\.exs|Package\.swift|CMakeLists\.txt|deno\.jsonc?|bunfig\.toml|flake\.nix|BUILD(?:\.bazel)?|Makefile|justfile|\.nvmrc|\.node-version|\.python-version|rust-toolchain(?:\.toml)?|global\.json|Dockerfile|devcontainer\.json)$/i,
  externalCI: /(^|\/)(\.gitlab-ci\.ya?ml|\.travis\.ya?ml|Jenkinsfile|azure-pipelines\.ya?ml|bitbucket-pipelines\.ya?ml|\.circleci\/config\.ya?ml|\.buildkite\/[^/]+\.ya?ml)$/i,
  lock: /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|uv\.lock|poetry\.lock|Cargo\.lock|go\.sum|Gemfile\.lock|composer\.lock|bun\.lockb?|deno\.lock|mix\.lock|flake\.lock|packages\.lock\.json)$/,
  tests: /(?:^|\/)(?:__tests__|tests?|specs?)\/.*\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|cs|rb|php|swift|cpp|cc|cxx|c|h)$|[._](test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.py$|_test\.go$|_spec\.rb$|(?:Test|Tests)\.(?:java|kt|cs|swift)$/i,
  workflow: /^\.github\/workflows\/[^/]+\.ya?ml$/,
  qualityConfig: /(^|\/)(?:\.gitignore|\.editorconfig|CODEOWNERS|OWNERS|SECURITY[^/]*|(?:eslint|prettier|vitest|jest|playwright|cypress)\.config\.[^/]+|\.eslintrc[^/]*|\.prettier[^/]*|tsconfig[^/]*\.json|pyrightconfig\.json|mypy\.ini|pytest\.ini|tox\.ini|ruff\.toml|\.ruff\.toml|biome\.jsonc?|stryker[^/]*|\.golangci[^/]*|rustfmt\.toml|(?:docker-)?compose[^/]*\.ya?ml|openapi[^/]*|schema\.json|Taskfile\.ya?ml|\.tool-versions|mise\.toml|junit[^/]*\.xml|test-results[^/]*\.json|coverage[^/]*\.json|lcov\.info)$/i,
};
