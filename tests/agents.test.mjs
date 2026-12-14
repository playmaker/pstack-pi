import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseFrontmatter, parseList } from "../scripts/lib/frontmatter.mjs";
import { findTerms } from "../scripts/lib/terms.mjs";
import { AGENT_SPECS, PI_BUILTIN_TOOLS, transformAgent, upstreamAgentNames } from "../scripts/transforms/agents.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const templates = { "poteto-agent.pi.md": `${root}templates/poteto-agent.pi.md` };
const upstreamAgent = (n) => readFileSync(`${root}upstream/agents/${n}.md`, "utf8");

test("every upstream agent has a Pi spec", () => {
  assert.deepEqual(upstreamAgentNames(`${root}upstream/agents`), ["comment-sicko", "poteto-agent"]);
});

test("poteto-agent: all built-ins by default, nested delegation, no model, locates poteto-mode in Pi paths", () => {
  const out = transformAgent("poteto-agent", upstreamAgent("poteto-agent"), { templates });
  const fm = parseFrontmatter(out);
  assert.equal(fm.name, "poteto-agent");
  assert.equal(fm.allowed_subagents, "general-purpose");
  assert.equal(fm.model, undefined);
  assert.equal(fm.thinking, undefined);
  assert.equal(fm.is_background, undefined);
  assert.equal(fm.tools, undefined, "no tools: means every Pi built-in; an allowlist would bind to one environment");
  assert.ok(out.includes("skills/poteto-mode/SKILL.md"));
  assert.ok(out.includes("$PI_CODING_AGENT_DIR"));
  assert.ok(!out.includes(".cursor/"));
  assert.ok(out.includes("docs/harness/pi.md"));
});

test("comment-sicko: read-only tools, upstream prompt kept verbatim", () => {
  const out = transformAgent("comment-sicko", upstreamAgent("comment-sicko"), { templates });
  const fm = parseFrontmatter(out);
  assert.equal(fm.name, "comment-sicko");
  assert.deepEqual(parseList(fm.tools), ["read", "bash", "grep", "find", "ls"]);
  for (const t of parseList(fm.tools)) assert.ok(PI_BUILTIN_TOOLS.includes(t), `${t} is a Pi built-in`);
  assert.equal(fm.allowed_subagents, undefined);
  const upstreamBody = upstreamAgent("comment-sicko").split("---").slice(2).join("---").trim();
  assert.equal(out.split("---").slice(2).join("---").trim(), upstreamBody);
});

test("a generated agent contains no untranslated Cursor mechanism", () => {
  for (const name of ["poteto-agent", "comment-sicko"]) {
    const out = transformAgent(name, upstreamAgent(name), { templates });
    const leftover = findTerms(out).filter((t) => !["poteto-agent", "comment-sicko", "Cursor"].includes(t));
    assert.deepEqual(leftover, [], `${name}: ${leftover.join(", ")}`);
  }
});

test("a spec that names an extension tool is refused at build time", () => {
  const spec = AGENT_SPECS["comment-sicko"];
  const before = spec.tools;
  spec.tools = "read, some_private_tool";
  try {
    assert.throws(() => transformAgent("comment-sicko", upstreamAgent("comment-sicko"), { templates }), /bind to non-built-in tools: some_private_tool/);
  } finally {
    spec.tools = before;
  }
});

test("an upstream agent without a spec is refused", () => {
  assert.throws(() => transformAgent("other", "---\nname: other\n---\nbody", { templates }), /no Pi agent spec/);
  assert.throws(() => transformAgent("poteto-agent", "---\nname: someone-else\ndescription: x\n---\nbody", { templates }), /name mismatch/);
});
