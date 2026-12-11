import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findTerms } from "../scripts/lib/terms.mjs";
import { POTETO_MODE_REPLACEMENTS, transformPotetoMode } from "../scripts/transforms/poteto-mode.mjs";

const source = readFileSync(new URL("../upstream/skills/poteto-mode/SKILL.md", import.meta.url), "utf8");
const harness = readFileSync(new URL("../templates/poteto-mode-harness.md", import.meta.url), "utf8");

test("replaces the Subagents section's Cursor paths and names", () => {
  const out = transformPotetoMode(source, harness);
  assert.ok(out.includes("`/setup-pstack` writes `~/.pi/agent/pstack/models.md`"));
  assert.ok(out.includes("spawn `general-purpose`."));
  assert.ok(!out.includes("~/.cursor/rules/pstack-models.mdc"));
  assert.ok(!out.includes("generalPurpose"));
  assert.ok(!out.includes("defaults to Opus 5.5"));
});

test("inserts the Pi Harness section before the first H2 and keeps frontmatter", () => {
  const out = transformPotetoMode(source, harness);
  assert.ok(out.startsWith("---\nname: poteto-mode\n"));
  const firstH2 = out.search(/^## /m);
  assert.equal(out.slice(firstH2, firstH2 + 11), "## Harness\n");
  assert.ok(out.includes("docs/harness/pi.md"));
  const again = out.indexOf("## Harness", firstH2 + 1);
  assert.equal(again, -1, "Harness section must appear once");
});

test("the rewritten file names no other harness", () => {
  const out = transformPotetoMode(source, harness);
  for (const other of ["Claude Code", "Antigravity", "OpenCode", "Codex", "agent-transcripts"]) {
    assert.ok(!out.includes(other), `still mentions ${other}`);
  }
  assert.ok(!findTerms(out).includes("pstack-models.mdc"));
});

test("a moved anchor fails loudly with the replacement's label", () => {
  const broken = source.replace(POTETO_MODE_REPLACEMENTS[0][1], "moved");
  assert.throws(() => transformPotetoMode(broken, harness), (e) => e.message.includes("models file path") && e.message.includes("matched 0 times"));
});

test("an upstream Harness section is refused", () => {
  const withHarness = source.replace("## Non-negotiables", "## Harness\n\nx\n\n## Non-negotiables");
  assert.throws(() => transformPotetoMode(withHarness, harness), /already contains "## Harness"/);
});
