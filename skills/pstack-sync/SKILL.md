---
name: pstack-sync
description: Check cursor/plugins/pstack for upstream changes, classify them (accept / adapter / transform / decision), show the scope, and after confirmation update this Pi package's vendored upstream, skills, agents and logs. Use for /pstack-sync, "sync pstack", "update pstack from cursor", or "check upstream pstack".
disable-model-invocation: true
---

# pstack-sync

Keep this Pi package current with `cursor/plugins/pstack` without hand-merging. The scripts do the comparing and classifying; you do the showing, asking, and only-after-confirmation applying. `<pstack>` is the folder that holds `skills/`, `scripts/` and `upstream/` (the parent of the `skills/` folder that holds this file; `pstack_status` reports it as `packageRoot`).

## Hard rules

- Nothing outside `tmp/` is written before the user confirms. Not even a "small" fix.
- A `decision` item is never applied on your judgment alone. Each one gets the user's explicit resolution.
- Never push, never commit, never edit `upstream/` or the generated `skills/` and `agents/` by hand. `--apply` is the only writer; the user reviews and commits.
- Work from `<pstack>` with `bash`. Every command below is `node scripts/sync.mjs …` run from there.

## Steps

### 1. Report

Run `node scripts/sync.mjs --report`. With no `--source` it clones `cursor/plugins` sparsely into `tmp/sync-src` and compares that `pstack/` folder with `upstream/`. Pass `--source <path>` to compare against a local checkout instead (use it when offline or to test a fork). Exit code 0 with `Already up to date` means nothing changed in `pstack/`: say so, name the vendored version and commit from the report, and stop. When the report adds that the monorepo HEAD moved, tell the user plainly that other plugins in `cursor/plugins` changed, not pstack, and quote the last pstack commit and date it names. Do not re-run, do not log, do not look for work. The report lands in `tmp/sync/report.json` and `tmp/sync/report.md`; `tmp/` is git-ignored.

The script scans every changed file for the Cursor names from `scripts/lib/terms.mjs` and sorts each change:

- **accept** — wording or content with no new Cursor mechanism, or a new Cursor name that `docs/harness/pi.md` already maps. Taken as is.
- **adapter** — the file now uses a Cursor name with no row in `docs/harness/pi.md`. Needs a new `<!-- term:`<key>` -->` block (and a `TERMS` entry if the scanner did not know the name) before `build --check` can pass.
- **transform** — one of the core files (`skills/poteto-mode/SKILL.md`, `skills/setup-pstack/SKILL.md`, `agents/*.md`) changed. `scripts/transforms/` rewrites it; open the diff and check each replacement anchor still matches.
- **decision** — a new or removed skill, a removed file, or `LICENSE` changed. The user decides.

### 2. Show the scope

Print `tmp/sync/report.md` as the reply's core: the version jump (`from → to`), the commit, and every item under its category with its reasons. Then list exactly what `--apply` will do:

1. Replace `upstream/` and update `UPSTREAM.json`.
2. Regenerate `skills/` and `agents/` (`node scripts/build.mjs`).
3. Refresh `reports/cursor-terms.json`.
4. Run the tests.
5. Append one row each to `SYNC-LOG.md` and `CHANGELOG.md`.
6. Leave the working tree for review. No commit.

For **transform** items, open the upstream diff for that file (`git -C tmp/sync-src diff <old>..HEAD -- pstack/<path>` when the source is a clone, otherwise `diff upstream/<path> tmp/sync-src/<path>`) and say whether each replacement anchor in `scripts/transforms/*.mjs` still matches. If one does not, say what the new text says and propose the new Pi wording; that is part of the scope the user confirms.

For **adapter** items, propose the mapping row text for each unmapped name (what the Cursor thing is, what the Pi equivalent is, or "Cursor-only: skip with the line") and include it in the scope. If the name is not in `scripts/lib/terms.mjs`, propose the regex too.

### 3. Confirm

Use `ask_user_question` (numbered options in chat without it), one call with up to four questions:

- One question per **decision** item: "accept" (take the new skill / removal / license) or "skip" (leave the current vendored copy for that path). Multi-select is fine for several items with the same answer.
- One question per **adapter** item: "accept" (add the mapping row you proposed, then take the file) or "skip" (leave that file as it is). `--apply` refuses while any adapter or decision item is unresolved.
- "Apply the rest?" — options: apply everything as listed / apply only `accept` items (defer adapter and transform) / cancel.

Stop here and wait. Do not pre-fill answers, do not run `--apply` in the same turn as the question.

### 4. Apply

If the user cancelled, delete nothing and stop. Otherwise:

1. Add the agreed adapter rows to `docs/harness/pi.md` and any new `TERMS` entries to `scripts/lib/terms.mjs`. Update `scripts/transforms/` for any anchor that moved.
2. Run `node scripts/sync.mjs --apply tmp/sync/report.json` with one `--resolve <path>=accept|skip` per decision and adapter item the user answered, and `--source <path>` when step 1 used a local checkout.
3. `--apply` refuses while a decision or adapter item is unresolved; pass every resolution. It runs `build`, `scan`, and the tests, prunes generated files upstream no longer has, and appends one row each to `SYNC-LOG.md` and `CHANGELOG.md`. A failing transform anchor or test means upstream moved something the Pi rewrite depends on: report the exact error, do not patch around it, and ask.

### 5. Report

Say what was applied (version, commit, counts per category), list the files `git status` shows as the review set, and remind the user to review and commit. Suggest the commit title `sync: pstack <from> → <to>`. Then offer to run `/setup-pstack` when `setup-pstack` or the role table changed upstream.

## When there is nothing to do

An up-to-date report is a complete answer. Do not invent work, do not re-run with other sources unless asked, and do not touch `SYNC-LOG.md` (an up-to-date check is not logged).
