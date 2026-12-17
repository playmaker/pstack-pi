# Changelog

Changes to the Pi package. Upstream pstack content is vendored; this log records syncs and package work. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package follows [SemVer](https://semver.org/).

## [0.1.0] - 2026-12-17

Published to npm as `@zongchenghao/pstack-pi`.

### Changed

- Portability: `poteto-agent` no longer scopes `tools:` (all Pi built-ins by default) and `comment-sicko` names only Pi built-ins (`read, bash, grep, find, ls`). Neither agent, the adapter nor the templates name an extension tool or a provider id any more. `tests/portability.test.mjs` keeps it that way; the README documents every dependency with its fallback.

### Added

- Vendored upstream pstack **0.15.51** (`8b41f68`): 60 skills, 22 playbooks, `poteto-agent` and `comment-sicko`.
- `docs/harness/pi.md`: an adapter mapping every Cursor / Claude Code / Codex / OpenCode / Antigravity name pstack uses to its Pi equivalent, with machine-checked coverage.
- `scripts/`: term scanner (`scan.mjs`), build with `--check` (`build.mjs`), deterministic transforms for the three core files, model proposal and writer (`setup-pstack.mjs`), upstream sync (`sync.mjs`). Node ESM, no runtime dependencies.
- `agents/`: `poteto-agent` and `comment-sicko` as pi-subagents package agents.
- `extension/pstack.ts`: `/poteto-mode`, `/setup-pstack`, `/poteto-help`, `/pstack-sync` aliases; `/pstack-mode on|off|status` sticky mode; `pstack_status` tool.
- `skills/pstack-sync`: upstream sync skill with a confirmation gate.
