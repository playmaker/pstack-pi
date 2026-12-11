---
name: setup-pstack
description: Configure which models pstack uses per role and at what reasoning budget in Pi. Detects the models pi --list-models shows and writes ~/.pi/agent/pstack/models.md, which overrides the skill defaults. Use for /setup-pstack, "configure pstack models", "pstack budget", or changing pstack's model choices.
---

# Setup pstack

Write Pi's pstack settings file, `<agent dir>/pstack/models.md` (one model per role, at one reasoning budget). `<agent dir>` is `$PI_CODING_AGENT_DIR` or `~/.pi/agent`; `node <pstack>/scripts/setup-pstack.mjs --path` prints the exact path. Pi does not load the file on its own; pstack skills read it when they pick a model, so it takes effect at once, not in a new session.

The script does the detecting, proposing, validating and writing; you do the asking and confirming. Run it with `bash` from `<pstack>`. Never write a model id you have not confirmed is available. The aliases `inherit-parent` and `auto` are always valid even though they are not detected ids.

## Steps

### 1. Detect available models

Run `node <pstack>/scripts/setup-pstack.mjs --propose --budget keep`. It runs `pi --list-models` and prints JSON: `detected` (every `<provider>/<model>` you may pass as Agent `model`), `current` (the existing file's budget and roles, or null), `proposed` (a full role table for the current budget), `notes`, and `problems`. If `detected` is empty, ask the user to paste their `pi --list-models` output into a file and pass it with `--models <file>`. `thinking` models are preferred for every role; a model with `thinking: no` only fills a seat when nothing else exists.

### 2. Load current state

`current.roles` are the user's choices and `proposed` is the default table. A role in `current.dropped` (not in step 5, such as `hardest tasks`, `architect runners`, `reflect tooling`, or `why investigators`) is retired and is dropped by the next write; list each one you drop. A file written by Cursor or Claude Code (`~/.cursor/rules/pstack-models.mdc`, `~/.claude/rules/pstack-models.md`) is not read: its slugs are not Pi ids. When one exists, tell the user their roles start fresh here.

### 3. Budget, map, and confirm

**(a) Ask for a budget.** Use `ask_user_question` (numbered options in chat without it). Offer these three options with these exact labels, and name the current budget when the file records one. With no file, say that `large` matches the skill defaults.

- `large — xhigh reasoning`
- `medium — high reasoning`
- `small — medium reasoning`

**(b) Apply it.** Re-run `--propose --budget <label>`. Each seat's target is its default's level moved by the budget: `large` keeps it, `medium` lowers it one step, `small` two steps, on the ladder `xhigh` > `high` > `medium` > `low`. No seat runs above `xhigh`, and a seat at the bottom stays there. Panel seats keep their spacing (the cross-vendor seat sits one step above the others). On a re-run the script keeps every role's chosen ids and moves their levels by the budget change, so only a changed budget or a changed role needs a decision.

**(c) Show the roles and confirm.** Show every role with its model, `notes` (a panel with fewer vendors than seats, a seat on the parent model), and any value in `problems` as needing a choice. Ask whether to accept as-is or change specific roles, with the detected models plus `inherit-parent` and `auto` (both mean: the role runs on your chat model) as the options. For panel roles (`arena runners`, `interrogate reviewers`) the value is a list and one subagent runs per entry, alias entries included, so the list length sets the count. `arena cross-judge pool` is a list too, but arena runs one judge: it tries only values from a vendor other than the parent's, in list order, so order it by preference. An alias never judges. `swarm workers` is the default model for every worker unless a race assigns another model per arm.

### 4. Validate

Every real id written must be in `detected` and at `xhigh` or below. The script's `--write` refuses otherwise and prints each problem; fix the role and write again. Never pass `--force` unless the user insists on an undetected id.

### 5. Write the file

Run `node <pstack>/scripts/setup-pstack.mjs --write --budget <label>` plus one `--role "<role>: <values>"` per role the user changed (comma-separated values for a list role). It overwrites the whole file so re-runs stay idempotent, and prints the file it wrote plus any dropped roles. Shape:

```
# pstack model configuration (Pi). One line per role. Delete a line to fall back to the skill default.
# A value is `<provider>/<model> <level>` or `inherit-parent` / `auto` (role runs on the parent chat model: omit Agent `model` and `thinking`, spawn `general-purpose`). Alias entries in a panel list still count toward its fan-out.
# defaults: 3
# budget: large (xhigh)
feature, refactoring: <provider>/<model> xhigh
bug-fix: <provider>/<model> xhigh
perf-issue: <provider>/<model> xhigh
hillclimb: <provider>/<model> xhigh
judgment and prose: <provider>/<model> xhigh
arena runners: <provider>/<model> high, <provider>/<model> high, <other-provider>/<model> xhigh
arena cross-judge pool: <provider>/<model> high, <other-provider>/<model> xhigh
swarm workers: <provider>/<model> high
interrogate reviewers: <provider>/<model> high, <provider>/<model> high, <other-provider>/<model> xhigh
```

### 6. Confirm

Tell the user the file path and that pstack skills read it at task start. Re-running this skill updates it.

### 7. Offer a verification skill (optional)

Check whether the project has a way to drive the real app for proof (a `verify-*` skill, or an existing harness). If not, offer once: "want a project-local verification skill, so agents can drive the app the way a user does and prove changes work? I can generate one with /create-verification-skill." On yes, read `<pstack>/skills/create-verification-skill/SKILL.md` and follow it. On no, move on without pushing.

### 8. Offer a formal verification skill (optional)

Check whether the project already has a formal verification skill (a project skill that runs a model checker, a proof, or another verifier against the code). If not, offer once: "want a formal verification skill, so agents can prove a key property of your code holds in every case in scope, not only the cases tests reach? I can generate one with /create-formal-verification-skill." On yes, read `<pstack>/skills/create-formal-verification-skill/SKILL.md` and follow it. On no, move on without pushing.
