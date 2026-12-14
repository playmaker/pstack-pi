// Generate Pi role agents from upstream `agents/*.md`.
//
// Upstream agent files use Cursor's plugin-agent format (`model:` slug,
// `is_background`). Pi (pi-subagents) takes optional `tools`, optional
// `allowed_subagents`, and no model: the caller passes `model`/`thinking` from
// the role's line, so /setup-pstack changes apply at once.
//
// Portability: `tools:` names only Pi's seven built-ins (read, bash, edit,
// write, grep, find, ls). Never an extension tool — an unknown name fires a
// tools-error in environments without that extension. `poteto-agent` omits
// `tools:` entirely, which means "all built-ins", so it works everywhere.

import { readFileSync, readdirSync } from "node:fs";
import { parseFrontmatter, renderFrontmatter, splitFrontmatter } from "../lib/frontmatter.mjs";
import { findTerms } from "../lib/terms.mjs";

/** Pi's built-in tools. A `tools:` entry outside this set would bind the agent to an extension. */
export const PI_BUILTIN_TOOLS = ["read", "bash", "edit", "write", "grep", "find", "ls"];

export const AGENT_SPECS = {
  "poteto-agent": {
    template: "poteto-agent.pi.md",
    // No `tools:` → every built-in. Extension tools (MCP included) are not
    // surfaced by default, which matches upstream's "agent mode".
    allowed_subagents: "general-purpose",
  },
  "comment-sicko": {
    // Read-only: it reports, never edits. `bash` stays for reading diffs.
    tools: "read, bash, grep, find, ls",
  },
};

/** The terms a generated agent file may still contain (translated by the adapter, not removed). */
const ALLOWED_TERMS = new Set(["poteto-agent", "comment-sicko", "Cursor"]);

export function transformAgent(name, source, { templates }) {
  const spec = AGENT_SPECS[name];
  if (!spec) throw new Error(`no Pi agent spec for upstream agent "${name}"`);
  const { frontmatter } = splitFrontmatter(source);
  if (frontmatter === null) throw new Error(`agents/${name}.md: frontmatter not found`);
  const upstream = parseFrontmatter(source);
  if (!upstream.description) throw new Error(`agents/${name}.md: no description`);
  if (!upstream.name || upstream.name !== name) throw new Error(`agents/${name}.md: name mismatch (${upstream.name})`);

  const body = spec.template
    ? splitFrontmatter(readFileSync(templates[spec.template], "utf8")).body.trimEnd() + "\n"
    : splitFrontmatter(source).body.trimEnd() + "\n";
  // The upstream description names Cursor's `generalPurpose`; write Pi's type.
  const description = upstream.description.replace(/generalPurpose/g, "general-purpose");
  const fields = { name, description };
  if (spec.tools) {
    const unknown = spec.tools.split(", ").map((t) => t.trim()).filter((t) => !PI_BUILTIN_TOOLS.includes(t));
    if (unknown.length > 0) throw new Error(`agents/${name}.md: tools bind to non-built-in tools: ${unknown.join(", ")}`);
    fields.tools = spec.tools;
  }
  if (spec.allowed_subagents) fields.allowed_subagents = spec.allowed_subagents;
  const out = renderFrontmatter(fields, body);

  const leftover = findTerms(out).filter((t) => !ALLOWED_TERMS.has(t));
  if (leftover.length > 0) {
    throw new Error(`agents/${name}.md: Pi version still uses Cursor names: ${leftover.join(", ")}`);
  }
  return out;
}

/** Upstream agent names (file stems) under `agentsDir`; a new one must get an AGENT_SPECS entry. */
export function upstreamAgentNames(agentsDir) {
  return readdirSync(agentsDir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => f.replace(/\.md$/, ""))
    .sort();
}
