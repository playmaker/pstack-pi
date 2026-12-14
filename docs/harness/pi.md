# pstack in Pi

pstack was written for Cursor. Its skills use Cursor's tool names, model slugs and paths. In Pi, read this file once per session (the `poteto-mode` skill and every skill that mentions Cursor names points here), then read each Cursor name through the tables below.

`<pstack>` is this package's root: the folder that holds `skills/`, `agents/` and `docs/`. Pi tells you where the current skill lives, so `<pstack>` is the parent of the `skills/` directory that contains it. Never fetch pstack files from GitHub; read the local copy. When the user needs a link, give `https://github.com/cursor/plugins/blob/main/pstack/<path>`.

If a Cursor field has no row below, drop it and say so in your reply. Never pass a field or value the tool schema rejects. If `pstack_status` is available, call it once at task start: it reports the models file, this adapter, sticky-mode state and the vendored upstream version.

<!-- term:`Task` -->
**`Task` → the `Agent` tool** (from `pi-subagents`). Same position in a step, same meaning: spawn one subagent with a self-contained brief. Map fields with the rows below. Give each `Agent` call a 3–5 word `description`. When pstack says "the chat that receives `/poteto-mode` owns every Task spawn", that chat is you; do the orchestration yourself and never let a delegate spawn the next playbook step. If the `Agent` tool is absent (pi-subagents not installed), do each delegated step yourself, one after another, and say in your reply that you lost independent context.

<!-- term:AskQuestion -->
**`AskQuestion` → `ask_user_question`**, when an extension in this session provides it (any package that registers a tool with that name). Same options and descriptions; 2–4 options per question, up to 4 questions per call. Without the tool, ask in chat with numbered options and wait.

<!-- term:AskUserQuestion -->
**`AskUserQuestion` (Claude Code's name) → `ask_user_question`** in Pi. Same mapping as `AskQuestion`.

<!-- term:todolist -->
**"Open a todolist" / "copy steps into the todolist tool" → `TaskCreate`**, then `TaskUpdate` to mark each step `in_progress` / `completed`, and `TaskList` to read it back. One task per playbook step, in order, with the step text verbatim in `subject`/`description`. A step you skip stays in the list with `skip: <reason>` in its description. Without the tasks extension, keep the list in your reply and update it at each phase.

<!-- term:generalPurpose -->
**`subagent_type: generalPurpose` → `subagent_type: "general-purpose"`**. Use it whenever pstack says general purpose: for `inherit-parent`/`auto` roles (no `model`), and for any delegate that is not `poteto-agent` or a role the routed skill names. Case-insensitive; `"general-purpose"` is exact.

<!-- term:poteto-agent -->
**`poteto-agent` is a package agent**: `subagent_type: "poteto-agent"`. Its definition ships in `<pstack>/agents/poteto-agent.md` and it opts into nested delegation. Start its brief with the absolute path: `Read <pstack>/skills/poteto-mode/SKILL.md in full, including its Principles section, before any work.` Then give the task. Pass `model` and `thinking` from the role's line in the models file (see `pstack-models.mdc`); the agent itself has no default model. If `poteto-agent` does not resolve (package agents disabled), spawn `general-purpose` with the same brief and say so.

<!-- term:comment-sicko -->
**`comment-sicko` is a package agent**: `subagent_type: "comment-sicko"`, read-only tools. Same rule: its brief starts with the absolute path to `<pstack>/agents/comment-sicko.md` only when you spawn `general-purpose` instead; the package agent already contains the prompt.

<!-- term:`readonly: true` -->
**`readonly: true` → `subagent_type: "Explore"`** for pure reading, or a package agent whose `tools` list excludes `edit`/`write` (as `comment-sicko` does). `Explore` keeps `bash`, so the brief also says "do not edit files", and you check `git status` afterward. `readonly: false` → omit and use `general-purpose` or the named agent.

<!-- term:`environment: "cloud"` -->
**`environment: "cloud"` → `isolation: "worktree"`** on the `Agent` call. Pi runs the worker locally in its own git worktree; when it finishes, the worktree is removed and its commits are kept on a named branch, which the result reports. Never describe this as a cloud agent to the user. `environment: "local"` → omit `isolation`. A step that needs the cloud agent's own machine or dashboard is Cursor-only; see `Cursor-only features`.

<!-- term:cloud_base_branch -->
**`cloud_base_branch: <b>` → the first line of the brief**: `Check out <b> before you start.` With `isolation: "worktree"`, name the branch or commit the worker should base on; Pi's worktree starts from the current HEAD otherwise.

<!-- term:`run_in_background: true` -->
**`run_in_background: true` is the default in Pi** — omit it. Background agents notify you when they finish; do not poll or sleep. Pass `run_in_background: false` only when your very next action depends on the result and nothing else can usefully happen. `run_in_background: false` → keep that value.

<!-- term:`resume` -->
**`resume` → `resume: "<agent_id|name>"`** on a new `Agent` call, or `steer_subagent` / `get_subagent_result` for a running or finished one. Give the agent a `name` (letters, digits, `_`, `-`) so later steps can address it. pstack's rule is unchanged: spawn fresh by default; resume only when the work needs state that lives in that agent (its checkout, uncommitted changes, a process it still runs).

<!-- term:file_attachments -->
**`file_attachments` → list the absolute paths in the brief.** Pi's `Agent` has no attachment field. Give paths, never inlined file contents.

<!-- term:claude- -->
**A `claude-<family>-<version>-<effort>[-fast]` slug is a Cursor model id.** Never pass it to `Agent`. Resolve it in this order: the role's line in the models file (see `pstack-models.mdc`); else the calling skill's fallback; else a detected model of the same family (`pi --list-models`); else omit `model`. Split the slug: family, then effort as the last token (or the token before a trailing `fast`). Map effort with `xhigh → thinking: "xhigh"`, `high → "high"`, `medium → "medium"`, `low → "low"`. Drop `-fast`; Pi has no speed variant. Say in your reply which model you used.

<!-- term:grok- -->
**A `grok-*` slug is a Cursor model id.** Same resolution as `claude-`. In Pi a Grok model, when present, appears in `pi --list-models` under whatever provider serves it; pass the exact `<provider>/<model>` id it lists or omit `model`.

<!-- term:gpt- -->
**A `gpt-*` slug is a Cursor model id.** Same resolution as `claude-`. Match the family to a detected `gpt-*` model if one exists; otherwise omit `model`.

<!-- term:gemini- -->
**A `gemini-*` slug (such as `gemini-4-neon-xhigh`) is a Cursor model id.** Same resolution as `claude-`. Panels use it for vendor diversity: when no Gemini model is detected, use a detected model from a provider other than the parent's, in the order the models file lists; if every candidate shares the parent's provider, say so and run the panel on one vendor.

<!-- term:inherit-parent -->
**`inherit-parent` and `auto` → omit `model` (and `thinking`) on the `Agent` call** and spawn `general-purpose`; the role runs on your chat model. Alias entries in a panel list still count toward its fan-out. An alias never judges in a cross-judge pool.

<!-- term:pstack-models.mdc -->
**The pstack settings file is `<agent dir>/pstack/models.md`**, where `<agent dir>` is `$PI_CODING_AGENT_DIR` or `~/.pi/agent`. Pi does not load it automatically: read it at task start when it exists (one `# budget` line, one line per role). A role with no line keeps the skill's default. A value is `<provider>/<model> <level>` or `inherit-parent` / `auto`; a list role has comma-separated values. Pass the level as `thinking`. If the file is missing, use the skill's default slug through the `claude-` row and tell the user once that `/setup-pstack` has not been run. `/setup-pstack` (the skill) writes this file; never put role lines in `AGENTS.md`.

<!-- term:.cursor/skills/ -->
**`.cursor/skills/` (project) and `~/.cursor/skills/` (user) → `.pi/skills/` and `~/.pi/agent/skills/`.** Pi also reads `.agents/skills/` and `~/.agents/skills/`. When pstack says "install this skill into the project", write it under `.pi/skills/<name>/SKILL.md`.

<!-- term:~/.cursor/plugins/ -->
**`~/.cursor/plugins/` and `.cursor-plugin/plugin.json` → this package.** pstack is installed as a Pi package; its files are under `<pstack>`. To find another installed copy, search `$PI_CODING_AGENT_DIR` (default `~/.pi/agent`) for files ending in `skills/poteto-mode/SKILL.md` and prefer the one whose `package.json` has the highest `version`. `pi list` shows the package source.

<!-- term:.cursor/rules/ -->
**`~/.cursor/rules/*.mdc` "always-applied rule" → `AGENTS.md`.** Pi loads `~/.pi/agent/AGENTS.md` and the project `AGENTS.md` into every session and never reads `.mdc` files. The models rule is the exception: it lives in `pstack/models.md` (see `pstack-models.mdc`). When a step says "write a rule", write to the project `AGENTS.md` only when the user asked for it; otherwise report the text and let the user place it.

<!-- term:agent-transcripts -->
**Transcripts: `agent-transcripts/` → `~/.pi/agent/sessions/--<slug>--/*.jsonl`**, where `<slug>` is the workspace path with the leading slash dropped and every character that is not a letter or digit turned into `-` (so `/Users/you/proj` → `--Users-you-proj--`). Under `$PI_CODING_AGENT_DIR`, replace `~/.pi/agent`. Subagent transcripts are under `~/.pi/agent/subagents/`. Read only the active workspace's sessions, never other projects'. The newest `.jsonl` in the folder is the current session.

<!-- term:Cursor-only features -->
**Cursor-only, with no Pi equivalent. When a step needs one, write one line, `Skipped in Pi: <step>. <reason>.`, then go on. Do not stop, ask, or retry.** When a later step needs what the skipped step made, leave a placeholder and name it in the line.
- Cursor Automations (routines, `update_state`, `api2.cursor.sh/automations` webhooks, routine wakes, `SendToUser`): skip with the line. An "automation prompt" file is still useful as a brief for one run; say so.
- Bugbot: its PR comments are ordinary GitHub review threads, so triage them with `gh api`. Skip a step that starts, waits for or configures Bugbot when the PR has no Bugbot check.
- Cursor cloud agents: the dashboard, its machine, its status: skip. The worker itself maps to `isolation: "worktree"` (see `environment: "cloud"`).
- A built-in PR tool: use `gh pr …`. That is a replacement, not a skip; write no line.
- `cursor-team-kit` skills: `deslop` → reread the diff before commit and cut AI slop yourself (`unslop`); `control-cli` → tmux or a PTY (`interactive_shell`); `control-ui` → Playwright or a CDP browser for web and Electron.
- `create-skill`: use the `skill-creator` skill when installed, else follow the Agent Skills format at https://agentskills.io.

<!-- term:`/loop` -->
**Cursor's `/loop` → `interactive_shell` in `monitor` mode**, with one trigger per condition the step names (`regex` or `literal`), or a `dispatch` that wakes you when the command ends. Without `interactive_shell`, wait with a timed shell command (`sleep N && <check>`) and re-check yourself. Never busy-poll. Stop conditions and iteration caps the playbook names still apply.

<!-- term:custom mode -->
**"Pick `/poteto-mode` from the `/` menu and press option+enter" (a Cursor custom mode that stays across turns) → `/pstack-mode on`**, the command this package's extension registers. It prefixes every later turn with the instruction to work in `poteto-mode` and survives `/reload` and resume. `/pstack-mode off` clears it; `/pstack-mode status` reports it. Plain `/poteto-mode <task>` attaches the skill to one message only, exactly like Enter in Cursor.

<!-- term:Cursor plan mode -->
**Cursor plan mode has no Pi switch.** When a step says "enter plan mode" or "switch to plan", stay read-only by choice: use `Explore` subagents, write nothing, present the plan, and wait for the user's go-ahead before any edit.

<!-- term:.cursor/ -->
**Any other `.cursor/…` path → the Pi equivalent under `$PI_CODING_AGENT_DIR` (default `~/.pi/agent/`)**: `.cursor/projects/` → `sessions/`, `.cursor/mcp.json` → `mcp.json`, `.cursor/plugins/` → this package. If no equivalent exists, the thing is Cursor-only; see `Cursor-only features`.

<!-- term:Cursor -->
**"Cursor" means the harness pstack was written for.** Read it as "Pi" when the sentence is about where you run, and as "the user's editor" when it is about a UI action (open a file, a tab, a menu) — then skip with the line, since Pi has no editor UI. "Cursor's best-of-all-models" means: use any model `pi --list-models` shows.

<!-- term:Claude Code -->
**Claude Code names are not Pi names either.** `Agent` is the same tool name but its `model` takes `opus`/`sonnet`/`haiku` aliases that Pi does not have — pass full `provider/modelId` ids. `TodoWrite` → `TaskCreate`. `/pstack:<name>` → `/skill:<name>` (or `/poteto-mode` etc. via the extension). `~/.claude/rules/pstack-models.md` and `.claude/skills/` → `pstack/models.md` and `.pi/skills/`. `subagent_type: "general-purpose"` is the same. `effort` → `thinking`.

<!-- term:Codex -->
**Codex names (`spawn_agent`, `~/.codex/sessions/…`, `agents/openai.yaml`, `$skill`) are another harness's.** Ignore them; use the Pi rows.

<!-- term:OpenCode -->
**OpenCode names (`task` tool, `question`, `subagent_type: general`, `~/.local/share/opencode/`) are another harness's.** Ignore them; use the Pi rows.

<!-- term:Antigravity -->
**Antigravity names (`invoke_subagent`, `ask_question`, `schedule`, `.gemini/…`) are another harness's.** Ignore them; use the Pi rows.

## Models

| Cursor | Pi |
| --- | --- |
| `claude-opus-5-5-xhigh-fast` | `model: "<provider>/<id>"` from the role's line, `thinking: "xhigh"` |
| `claude-fable-5-2-high` | same shape, `thinking: "high"` |
| `gemini-4-neon-xhigh` | a detected non-Claude model, `thinking: "xhigh"` |
| `inherit-parent`, `auto` | omit `model` and `thinking` |
| effort in the slug | `thinking`: `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max` — never above the budget's level; `max` only when the user asks |
| `-fast` | nothing |

## Tools

| Cursor / Claude Code | Pi |
| --- | --- |
| `Task` | `Agent` |
| `AskQuestion`, `AskUserQuestion` | `ask_user_question` |
| todolist, `TodoWrite` | `TaskCreate`, `TaskUpdate`, `TaskList` |
| `Grep`, `Glob` | `grep`, `find` (Pi built-ins), or whatever grep/find tools the session offers; `bash` with `rg` when neither exists |
| `Read` | `read` |
| `Skill` | `read` the SKILL.md and follow it; or `/skill:<name>` when telling the user |
| `WebFetch`, `WebSearch` | `mcp` web tool when configured; else say so |

## Paths

| Cursor | Pi |
| --- | --- |
| `.cursor/skills/`, `~/.cursor/skills/` | `.pi/skills/`, `~/.pi/agent/skills/` (also `.agents/skills/`, `~/.agents/skills/`) |
| `~/.cursor/plugins/`, `.cursor-plugin/plugin.json` | this package; `pi list` |
| `~/.cursor/rules/*.mdc` | `AGENTS.md`; the models rule → `~/.pi/agent/pstack/models.md` |
| `~/.cursor/projects/<slug>/agent-transcripts/` | `~/.pi/agent/sessions/--<slug>--/*.jsonl` |
| `.cursor/mcp.json` | `~/.pi/agent/mcp.json` |
| `<agent dir>` | `$PI_CODING_AGENT_DIR`, default `~/.pi/agent` |
