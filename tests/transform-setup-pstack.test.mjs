import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findTerms } from "../scripts/lib/terms.mjs";
import { transformSetupPstack } from "../scripts/transforms/setup-pstack.mjs";

const source = readFileSync(new URL("../upstream/skills/setup-pstack/SKILL.md", import.meta.url), "utf8");
const template = readFileSync(new URL("../templates/setup-pstack.pi.md", import.meta.url), "utf8");

test("keeps upstream frontmatter keys and the disable flag, replaces the description", () => {
  const out = transformSetupPstack(source, template);
  assert.ok(out.startsWith("---\nname: setup-pstack\n"));
  assert.ok(out.includes("~/.pi/agent/pstack/models.md"));
  assert.ok(!out.includes("always-applied rule that overrides"));
});

test("the Pi body has all 8 steps and no Cursor names beyond the documented ones", () => {
  const out = transformSetupPstack(source, template);
  const steps = [...out.matchAll(/^### (\d+)\. /gm)].map((m) => Number(m[1]));
  assert.deepEqual(steps, [1, 2, 3, 4, 5, 6, 7, 8]);
  const terms = findTerms(out).filter((t) => !["Cursor", "Claude Code", ".cursor/", ".cursor/rules/", "pstack-models.mdc", "inherit-parent", "poteto-agent", "todolist"].includes(t));
  assert.deepEqual(terms, [], `unexpected Cursor mechanisms: ${terms.join(", ")}`);
  assert.ok(!out.includes("claude-opus"));
  assert.ok(!out.includes("gemini-4"));
  assert.ok(out.includes("large — xhigh reasoning"));
  assert.ok(out.includes("xhigh` > `high` > `medium` > `low"));
});

test("refuses when upstream restructures the steps", () => {
  assert.throws(() => transformSetupPstack(source.replace("### 8. Offer", "### 9. Offer"), template), /expected 8 steps/);
});
