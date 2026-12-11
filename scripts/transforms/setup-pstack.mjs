// setup-pstack is replaced whole: its body is entirely about Cursor slugs and
// the Cursor rules file. The upstream frontmatter (name, description, flags) is
// kept so the skill still routes the same.

import { splitFrontmatter, renderFrontmatter } from "../lib/frontmatter.mjs";

export function transformSetupPstack(source, template) {
  const { frontmatter, body } = splitFrontmatter(source);
  if (frontmatter === null) throw new Error("setup-pstack/SKILL.md: frontmatter not found");
  if (!/^### 8\. /m.test(body)) {
    throw new Error("setup-pstack/SKILL.md: expected 8 steps upstream; the skill's structure changed, review templates/setup-pstack.pi.md.");
  }
  const fields = {};
  for (const line of frontmatter.split("\n")) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    fields[line.slice(0, idx).trim()] = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
  }
  // The Pi version is no longer only an "always-applied rule" writer.
  fields.description =
    "Configure which models pstack uses per role and at what reasoning budget in Pi. Detects the models pi --list-models shows and writes ~/.pi/agent/pstack/models.md, which overrides the skill defaults. Use for /setup-pstack, \"configure pstack models\", \"pstack budget\", or changing pstack's model choices.";
  return renderFrontmatter(fields, template.trimEnd() + "\n");
}
