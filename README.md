# pstack-pi

[**English**](./README.md) · [简体中文](./README.zh-CN.md)

A native **Pi package** for [pstack](https://github.com/cursor/plugins/tree/main/pstack) — Lauren Tan (poteto)'s 60 skills, 22 playbooks, the `poteto-agent` delegate and per-role reasoning budgets. The methodology is kept verbatim; the Cursor / Claude Code tool names, model slugs, paths and Cursor-only features are translated into their Pi equivalents by one machine-checked adapter, so `poteto-mode` and its playbooks run as designed in Pi: `Agent` delegation, cross-vendor review panels, worktree isolation, and a sticky mode across turns. A `pstack-sync` skill checks upstream on demand and decides, with you, how to update.

> Upstream `pstack` 0.15.51 @ `8b41f68` (2026-12-10) · MIT · derived from `cursor/plugins/pstack`

## Dependencies

The package binds to no model and no private tool. Models are discovered at setup time from `pi --list-models`; every tool it names is either a Pi built-in, its own, or an extension listed here. Each optional dependency has a fallback in the adapter, so the package works without it.

| Dependency | Package | Why | Without it |
| --- | --- | --- | --- |
| Pi | `@earendil-works/pi-coding-agent` ≥ 1.9 | host; supplies `typebox` and the extension API as peers | — |
| **pi-subagents** (required) | [`npm:@tintinweb/pi-subagents`](https://github.com/tintinweb/pi-subagents) ≥ 0.26 | the `Agent` tool and the package-shipped agents `poteto-agent` / `comment-sicko` | pstack's delegated steps run sequentially in the main chat, with a note that independent context is lost |
| ask-user-question (optional) | any extension that registers `ask_user_question`, e.g. `npm:@juicesharp/rpiv-ask-user-question` | `/setup-pstack` and `pstack-sync` confirmations | questions are asked in chat with numbered options |
| pi-tasks (optional) | `npm:@tintinweb/pi-tasks` | the playbook step list (`TaskCreate` / `TaskUpdate`) | the list is kept in the reply and updated each phase |
| interactive-shell (optional) | `npm:pi-interactive-shell` | stands in for Cursor's `/loop` (monitor mode) | a timed shell command (`sleep N && <check>`) and re-check |
| skill-creator (optional) | any `skill-creator` skill, e.g. `npm:@asnd/skill-creator` | stands in for Cursor's `create-skill` | follow the Agent Skills format at agentskills.io |

Verified with Pi 1.9.1 and 1.10.0, pi-subagents 0.26.3. `tests/portability.test.mjs` fails the build if a hand-written file starts naming a tool outside this table or a specific provider.

## Install

```bash
pi install npm:@zongchenghao/pstack-pi               # or: pi install git:github.com/playmaker/pstack-pi
pi
/skill:setup-pstack                                    # pick a budget; writes ~/.pi/agent/pstack/models.md
/poteto-mode <task>                                    # go
```

After installing:

- `/skill:<name>` runs any skill. `/poteto-mode`, `/setup-pstack`, `/poteto-help` and `/pstack-sync` are aliases without the prefix.
- `/pstack-mode on|off|status` keeps poteto-mode on across turns (Pi's answer to Cursor's custom mode); it survives `/reload` and resume.
- `/agents` lists the package agents `poteto-agent` and `comment-sicko`.
- The `pstack_status` tool reports the models file, the adapter path, sticky state and the vendored upstream version.

## Layout

```
upstream/             cursor/plugins/pstack, vendored verbatim (read-only; UPSTREAM.json pins it)
skills/               built: upstream/skills + a one-line adapter pointer in skills that use Cursor names
                      + Pi versions of three core files + the hand-written pstack-sync skill
agents/               built: poteto-agent, comment-sicko (pi-subagents format)
docs/harness/pi.md    the adapter: one mapping block per Cursor name (the only hand-maintained layer)
scripts/              build / scan / sync / setup-pstack and lib (Node ESM, no runtime dependencies)
templates/            Pi sources of the three core files
extension/            Pi extension: command aliases, sticky mode, pstack_status
tests/                node --test (hermetic: a frozen upstream fixture, no network)
reports/              scanner baseline: which Cursor names each upstream file uses
```

## How the adaptation works

Upstream skill text is **byte-identical** to `cursor/plugins`. `scripts/scan.mjs` uses a term list (seeded from Cursor's own `generate-pstack-harness-trees.mjs`, extended with the Claude Code / Codex / OpenCode / Antigravity names) to find which files use which Cursor mechanisms. `scripts/build.mjs` then injects one line under the frontmatter of those SKILL.md files — read `docs/harness/pi.md` first — and deterministically rewrites three core files:

| Core file | Rewrite |
| --- | --- |
| `skills/poteto-mode/SKILL.md` | inserts a Pi Harness section; in the Subagents section `~/.cursor/rules/pstack-models.mdc` → `~/.pi/agent/pstack/models.md`, `generalPurpose` → `general-purpose`, slug fallback → `pi --list-models` |
| `skills/setup-pstack/SKILL.md` | replaced whole by the Pi version: detection via `pi --list-models`, a `<provider>/<model> <level>` role table, the three budgets and the `xhigh > high > medium > low` ladder, panels grouped by provider |
| `agents/poteto-agent.md`, `comment-sicko.md` | pi-subagents frontmatter (`tools`, `allowed_subagents`, no `model`: the caller passes it per role); the lookup path becomes `$PI_CODING_AGENT_DIR` |

Every replacement asserts its anchor. If upstream moves a sentence, `build --check` fails instead of drifting silently; so does a missing adapter row for any scanner term.

Cursor-only features (Automations, Bugbot, cloud agents, `/loop`, `create-skill`, `cursor-team-kit`) each have a destination in the adapter: `/loop` → `interactive_shell` monitor mode, cloud agent → `isolation: "worktree"`, `create-skill` → `skill-creator`; the rest follow Claude Code's convention of one line, `Skipped in Pi: <step>. <reason>.`, then continue.

## Staying in sync with upstream

```text
/skill:pstack-sync
```

1. Fetches `cursor/plugins/pstack` (or `--source <local path>`), diffs it against `upstream/`, and writes a report to `tmp/sync/report.md`: version jump, changed files, Cursor names added or removed per file.
2. Classifies every change as **accept** (content only), **adapter** (a Cursor name with no mapping yet), **transform** (a core file changed) or **decision** (new or removed skill, removed file, license change).
3. Shows the scope and exactly what `--apply` will do, asks for your resolution of each decision and adapter item, and waits.
4. On confirmation: replaces `upstream/`, rebuilds `skills/` and `agents/`, refreshes the baseline, runs the tests, appends one row each to `SYNC-LOG.md` and `CHANGELOG.md`. No commit, no push; the working tree is yours to review.

When nothing changed upstream it says so and writes nothing. Script-only use: `node scripts/sync.mjs --report`, then `--apply tmp/sync/report.json --resolve <path>=accept|skip`.

## Develop and verify

```bash
npm install          # devDependencies only: typescript, @types/node, and Pi's packages for typecheck
npm run check        # build --check (output current + adapter complete) + all tests, offline
npm run typecheck    # the extension against Pi's real types
node scripts/build.mjs   # regenerate skills/ and agents/ after changing templates or transforms
```

`npm run check` passes on a clean clone without network. Runtime behavior was verified in an isolated Pi agent directory: package agents in `/agents`, `pstack_status`, sticky mode across `/reload`, the `/poteto-mode` alias, and a real bug-fix run that delegated to `poteto-agent` with the role's model and fell back through providers exactly as the adapter prescribes.

## Relation to the community ports

- [`backnotprop/pstack`](https://github.com/backnotprop/pstack): a harness-neutral mirror kept in sync with upstream, but it treats Pi as the "no subagent tool" fallback and keeps Cursor model slugs.
- [`marcelormendes/poteto-pi`](https://github.com/marcelormendes/poteto-pi): proved the package-plus-role-agents shape, but is frozen at 2026-09, lacks 16 skills, and hardcodes the author's models.

This package never edits upstream skills by hand, so each upstream release costs one report and usually 0–3 mapping rows.

## Excluded from the vendored tree

`automations/` (Cursor Automations only), `assets/` and `.cursor-plugin/`. `statechart` is kept; it is not Cursor-specific.

## License

MIT. Upstream methodology © Lauren Tan, vendored from `cursor/plugins/pstack` under MIT. Pi adaptation © pstack-pi contributors.
