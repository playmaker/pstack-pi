// The package must run in any Pi, not just the one it was written on.
// These tests fail when a hand-written file binds to a private provider id,
// a private extension tool, or a machine-specific path.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PI_BUILTIN_TOOLS } from "../scripts/transforms/agents.mjs";
import { parseAdapter } from "../scripts/lib/adapter.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const HAND_WRITTEN = [
  "README.md",
  "README.zh-CN.md",
  "CHANGELOG.md",
  "SYNC-LOG.md",
  "package.json",
  "docs/harness/pi.md",
  "templates/poteto-mode-harness.md",
  "templates/setup-pstack.pi.md",
  "templates/poteto-agent.pi.md",
  "skills/pstack-sync/SKILL.md",
  "extension/pstack.ts",
  ...readdirSync(join(root, "scripts"), { withFileTypes: true }).filter((d) => d.isFile()).map((d) => `scripts/${d.name}`),
  ...readdirSync(join(root, "scripts/lib")).map((f) => `scripts/lib/${f}`),
  ...readdirSync(join(root, "scripts/transforms")).map((f) => `scripts/transforms/${f}`),
];
const text = (rel) => readFileSync(join(root, rel), "utf8");

const PI_BUILTINS = new Set(PI_BUILTIN_TOOLS);
const OWN_TOOLS = new Set(["pstack_status"]);
const OWN_COMMANDS = new Set(["poteto-mode", "setup-pstack", "poteto-help", "pstack-sync", "pstack-mode"]);
const PI_SUBAGENTS = new Set(["Agent", "steer_subagent", "get_subagent_result"]);
// Optional extensions, each with a documented fallback in the adapter and README.
const OPTIONAL_EXTENSION_TOOLS = new Set(["ask_user_question", "TaskCreate", "TaskUpdate", "TaskList", "interactive_shell"]);
const OPTIONAL_SKILLS = new Set(["skill-creator", "unslop", "create-verification-skill", "create-formal-verification-skill"]);
// Not tools, but backticked identifiers the hand-written files legitimately name:
// Cursor-side names (translated away by the adapter), pi-subagents / Agent
// fields, built-in agent types, Pi's extension API, and our own constants.
const CURSOR_NAMES = new Set([
  "Task",
  "AskQuestion",
  "AskUserQuestion",
  "TodoWrite",
  "Skill",
  "Read",
  "Grep",
  "Glob",
  "WebFetch",
  "WebSearch",
  "file_attachments",
  "update_state",
  "SendToUser",
  "deslop",
  "control-cli",
  "control-ui",
  // other harnesses' tool names, which the adapter tells the model to ignore
  "spawn_agent",
  "invoke_subagent",
  "ask_question",
  "question",
  "task",
]);
const AGENT_FIELDS = new Set(["run_in_background", "cloud_base_branch", "allowed_subagents", "isolation", "subagent_type", "inherit_context", "disallowedTools"]);
const BUILT_IN_AGENT_TYPES = new Set(["Explore", "Plan"]);
const PI_API = new Set(["sendUserMessage", "appendEntry", "registerCommand", "registerTool", "session_start", "session_tree", "agent_start", "waitForIdle", "getBranch", "hasUI", "list-models"]);
const MISC = new Set(["in_progress", "TERMS", "LICENSE", "pi", "pi-subagents", "node", "npm", "gh", "rg", "git", "tmux", "playwright"]);
const ALLOWED = new Set([
  ...PI_BUILTINS,
  ...OWN_TOOLS,
  ...OWN_COMMANDS,
  ...PI_SUBAGENTS,
  ...OPTIONAL_EXTENSION_TOOLS,
  ...OPTIONAL_SKILLS,
  ...CURSOR_NAMES,
  ...AGENT_FIELDS,
  ...BUILT_IN_AGENT_TYPES,
  ...PI_API,
  ...MISC,
]);

test("every backticked tool-like identifier in hand-written files is a Pi built-in, ours, pi-subagents, or a documented optional extension", () => {
  const problems = [];
  for (const rel of HAND_WRITTEN.filter((r) => r.endsWith(".md") || r.endsWith(".ts"))) {
    const t = text(rel);
    for (const m of t.matchAll(/`([a-z][a-z0-9]*(?:_[a-z0-9]+)+|[A-Z][a-zA-Z]+)`/g)) {
      const id = m[1];
      if (ALLOWED.has(id)) continue;
      problems.push(`${rel}: \`${id}\``);
    }
  }
  assert.deepEqual(problems, [], `undocumented tool binding(s):\n${problems.join("\n")}`);
});

test("no private provider ids, machine paths, or personal names leak into hand-written files", () => {
  // `/Users/you/...` is the adapter's generic example path; anything else under /Users is a real home.
  // The npm package name is a public identifier read from package.json; only it is exempt, so a
  // scope that happens to contain a personal name does not fail while any other mention still does.
  const npmName = JSON.parse(text("package.json")).name;
  const banned = [/minimax/i, /yasoll/, /zongchenghao/, /\/Users\/(?!you\/)[a-z]+/, /custom-my-/, /qwen3?\.8/, /kimi-k3/, /@jd\.com/];
  const hits = [];
  for (const rel of HAND_WRITTEN) {
    const t = text(rel).replaceAll(npmName, "@scope/pkg");
    for (const re of banned) if (re.test(t)) hits.push(`${rel}: ${re}`);
  }
  assert.deepEqual(hits, [], `private binding(s):\n${hits.join("\n")}`);
});

test("generated agents never scope tools beyond Pi built-ins", () => {
  for (const name of ["poteto-agent", "comment-sicko"]) {
    const t = text(`agents/${name}.md`);
    const m = t.match(/^tools: (.*)$/m);
    if (!m) continue;
    for (const tool of m[1].split(",").map((x) => x.trim())) {
      assert.ok(PI_BUILTINS.has(tool), `${name}: \`${tool}\` is not a Pi built-in`);
    }
  }
});

test("the adapter documents a fallback for every optional extension it names", () => {
  const map = parseAdapter(text("docs/harness/pi.md"));
  const whole = Object.values(map).join("\n");
  for (const tool of OPTIONAL_EXTENSION_TOOLS) {
    if (!whole.includes(tool)) continue;
    const block = Object.entries(map).find(([, body]) => body.includes(tool))?.[1] ?? "";
    assert.ok(/without|when installed|when (an|the) extension|absent|else /i.test(block), `${tool}: no fallback sentence in its block`);
  }
});

test("package.json declares no runtime dependency and no private peer", () => {
  const pkg = JSON.parse(text("package.json"));
  assert.equal(pkg.dependencies, undefined, "runtime dependencies must be absent; Pi supplies the host packages");
  for (const name of Object.keys(pkg.peerDependencies ?? {})) {
    assert.ok(/^@earendil-works\/(pi-coding-agent|pi-agent-core|pi-tui)$|^typebox$/.test(name), `unexpected peer ${name}`);
  }
  // devDependencies exist only for `npm run typecheck`: the host packages are
  // installed as dev deps so the extension compiles against real types.
  assert.deepEqual(Object.keys(pkg.devDependencies ?? {}).sort(), [
    "@earendil-works/pi-coding-agent",
    "@types/node",
    "typebox",
    "typescript",
  ]);
});
