import { test } from "node:test";
import assert from "node:assert/strict";
import { TERMS, findTerms } from "../scripts/lib/terms.mjs";

test("every term has a unique key and a regex", () => {
  const keys = TERMS.map((t) => t.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const t of TERMS) assert.ok(t.re instanceof RegExp, `${t.key} has no regex`);
});

test("hits the Cursor mechanisms pstack actually uses", () => {
  const text = [
    "Spawn with `Task` and subagent_type: generalPurpose.",
    "Set readonly: true and environment: \"cloud\" with cloud_base_branch.",
    "Keep run_in_background: true; use `resume` only when state is costly.",
    "Write ~/.cursor/rules/pstack-models.mdc; skills live in .cursor/skills/.",
    "Search ~/.cursor/plugins/ for skills/poteto-mode/SKILL.md.",
    "Default model claude-opus-5-5-xhigh-fast, panel gemini-4-neon-xhigh or inherit-parent.",
    "Bugbot comments; read the agent-transcripts directory.",
  ].join("\n");
  const hits = new Set(findTerms(text));
  for (const key of [
    "`Task`",
    "generalPurpose",
    "`readonly: true`",
    "`environment: \"cloud\"`",
    "cloud_base_branch",
    "`run_in_background: true`",
    "`resume`",
    "pstack-models.mdc",
    ".cursor/skills/",
    "~/.cursor/plugins/",
    "claude-",
    "inherit-parent",
    "Cursor-only features",
    "agent-transcripts",
  ]) {
    assert.ok(hits.has(key), `expected hit: ${key}`);
  }
});

test("hits the other harnesses pstack names in its Harness section", () => {
  const hits = new Set(
    findTerms("In Claude Code use Agent with AskUserQuestion; Codex uses spawn_agent; OpenCode task; Antigravity invoke_subagent."),
  );
  for (const key of ["Claude Code", "AskUserQuestion", "Codex", "OpenCode", "Antigravity"]) {
    assert.ok(hits.has(key), `expected hit: ${key}`);
  }
});

test("does not hit ordinary words", () => {
  assert.deepEqual(findTerms("Finish the task list before you clipboard the output. The package is a tasked agent."), []);
});

test("does not hit Pi's own names", () => {
  assert.deepEqual(
    findTerms("Use the Agent tool with subagent_type: poteto-agent and ask_user_question. Tasks are tracked with TaskCreate."),
    ["poteto-agent"],
  );
});
