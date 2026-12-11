// Rewrite skills/poteto-mode/SKILL.md for Pi.
//
// Every replacement names its anchor and fails loudly when upstream moves it,
// so a sync that changes these lines becomes a `transform` item, never a
// silent miss.

import { readFileSync } from "node:fs";
import { splitFrontmatter } from "../lib/frontmatter.mjs";

const HARNESS_HEADING = "## Harness";
const FIRST_H2 = /^## /m;

// [label, search, replacement]. `search` must match exactly once.
export const POTETO_MODE_REPLACEMENTS = [
  [
    "models file path",
    "`/setup-pstack` writes `~/.cursor/rules/pstack-models.mdc`, whose per-role lines",
    "`/setup-pstack` writes `~/.pi/agent/pstack/models.md` (under `$PI_CODING_AGENT_DIR` when set; read it at task start, Pi does not load it for you), whose per-role lines",
  ],
  [
    "inherit-parent spawn type",
    "so omit `model` and spawn `generalPurpose`, because `poteto-agent` defaults to Opus 5.5.",
    "so omit `model` and `thinking` and spawn `general-purpose`.",
  ],
  [
    "Task tool name",
    "**Defaults for every `Task` call.** `run_in_background: true`, agent mode",
    "**Defaults for every `Task` (`Agent` in Pi) call.** Background by default (omit `run_in_background` in Pi), agent mode",
  ],
  [
    "Task tool rejects a slug",
    "If the Task tool rejects a slug, never pass it again. Fall back to the role's line or default, then the calling skill's fallback, then the closest valid slug of the same family, then omit `model`. Say so.",
    "If the Agent tool rejects a model id, never pass it again. Fall back to the role's line or default, then the calling skill's fallback, then the closest detected model of the same family (`pi --list-models`), then omit `model`. Say so.",
  ],
];

export function transformPotetoMode(source, harnessTemplate) {
  const { frontmatter, body } = splitFrontmatter(source);
  if (frontmatter === null) throw new Error("poteto-mode/SKILL.md: frontmatter not found");
  let text = body;
  for (const [label, search, replacement] of POTETO_MODE_REPLACEMENTS) {
    const count = text.split(search).length - 1;
    if (count !== 1) {
      throw new Error(
        `poteto-mode/SKILL.md: replacement "${label}" matched ${count} times (expected 1). Upstream moved this text; update scripts/transforms/poteto-mode.mjs.`,
      );
    }
    text = text.replace(search, replacement);
  }
  if (text.includes(HARNESS_HEADING)) {
    throw new Error(`poteto-mode/SKILL.md: already contains "${HARNESS_HEADING}"; upstream added a Harness section, decide how to merge.`);
  }
  const m = text.match(FIRST_H2);
  if (!m) throw new Error("poteto-mode/SKILL.md: no level-2 heading to anchor the Harness section");
  const at = m.index;
  text = text.slice(0, at) + harnessTemplate.trimEnd() + "\n\n" + text.slice(at);
  return `---\n${frontmatter}\n---\n\n${text}`;
}

export function loadHarnessTemplate(path) {
  return readFileSync(path, "utf8");
}
