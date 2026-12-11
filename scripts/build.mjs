#!/usr/bin/env node
// Build the Pi package from `upstream/`.
//
//   node scripts/build.mjs            write skills/ and agents/
//   node scripts/build.mjs --check    exit 1 when the committed output is stale
//
// What build does, in order:
//   1. copy upstream/skills → skills/ byte-for-byte (a hand-written skill that
//      upstream does not ship, such as skills/pstack-sync, is left alone);
//   2. inject one pointer line under the frontmatter of every SKILL.md that
//      uses Cursor names, so the model reads the adapter before acting on them;
//   3. rewrite the three core files (poteto-mode, setup-pstack, agents) with
//      the deterministic transforms in scripts/transforms/;
//   4. generate agents/ from upstream/agents with Pi frontmatter.
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { parseArgv } from "./lib/args.mjs";
import { assertCoverage } from "./lib/adapter.mjs";
import { splitFrontmatter } from "./lib/frontmatter.mjs";
import { scanTree } from "./lib/scan.mjs";
import { TERM_KEYS } from "./lib/terms.mjs";
import { CORE_FILES } from "./lib/sync.mjs";
import { transformAgent, upstreamAgentNames } from "./transforms/agents.mjs";
import { transformPotetoMode } from "./transforms/poteto-mode.mjs";
import { transformSetupPstack } from "./transforms/setup-pstack.mjs";

import { ROOT } from "./lib/paths.mjs";
export { ROOT };

export const INJECTION =
  "> **Pi:** This skill uses Cursor's tool, model and path names. Read `<pstack>/docs/harness/pi.md` once this session before you act on any of them. `<pstack>` is the parent of the `skills/` folder that holds this file; `pstack_status` reports the path.";

// Core files carry their own Pi wording, so the generic pointer is not added.
const NO_INJECTION = new Set(["skills/poteto-mode/SKILL.md", "skills/setup-pstack/SKILL.md"]);
// Skills this repo owns; build never copies them from upstream and never deletes them.
export const HAND_WRITTEN_SKILLS = new Set(["pstack-sync"]);

/** Remove generated skill files that upstream no longer has. Keeps HAND_WRITTEN_SKILLS. */
function pruneStale(srcSkills, dstSkills) {
  const pruned = [];
  if (!existsSync(dstSkills)) return pruned;
  const upstreamSkills = new Set(readdirSync(srcSkills));
  for (const name of readdirSync(dstSkills)) {
    const dir = join(dstSkills, name);
    if (!statSync(dir).isDirectory()) continue;
    if (HAND_WRITTEN_SKILLS.has(name)) continue;
    if (!upstreamSkills.has(name)) {
      rmSync(dir, { recursive: true, force: true });
      pruned.push(`skills/${name}/`);
      continue;
    }
    const keep = new Set(walk(join(srcSkills, name)));
    for (const rel of walk(dir)) {
      if (keep.has(rel)) continue;
      rmSync(join(dir, rel));
      pruned.push(`skills/${name}/${rel}`);
    }
  }
  return pruned;
}

export function defaultContext(overrides = {}) {
  return {
    upstream: join(ROOT, "upstream"),
    out: ROOT,
    adapter: readFileSync(join(ROOT, "docs/harness/pi.md"), "utf8"),
    adapterPath: join(ROOT, "docs/harness/pi.md"),
    templates: {
      harness: join(ROOT, "templates/poteto-mode-harness.md"),
      setup: join(ROOT, "templates/setup-pstack.pi.md"),
      agents: { "poteto-agent.pi.md": join(ROOT, "templates/poteto-agent.pi.md") },
    },
    ...overrides,
  };
}

function walk(dir, base = dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name === ".DS_Store" || name === "node_modules" || name === ".git") return [];
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full, base) : [relative(base, full)];
  });
}

function copyFile(src, dest) {
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest);
  chmodSync(dest, statSync(src).mode);
}

/** Build into `out`. Returns `{ copied, injected, rewritten, generated }` path lists. */
export function build(ctx) {
  const { upstream, out, adapter, adapterPath, templates } = defaultContext(ctx);
  assertCoverage(TERM_KEYS, adapter, { adapterPath });

  const srcSkills = join(upstream, "skills");
  const dstSkills = join(out, "skills");
  const report = scanTree(upstream);
  const copied = [];
  const injected = [];

  const pruned = pruneStale(srcSkills, dstSkills);
  for (const skill of readdirSync(srcSkills).sort()) {
    const from = join(srcSkills, skill);
    if (!statSync(from).isDirectory()) continue;
    for (const rel of walk(from)) {
      copyFile(join(from, rel), join(dstSkills, skill, rel));
      copied.push(`skills/${skill}/${rel}`);
    }
    const skillMd = `skills/${skill}/SKILL.md`;
    if (NO_INJECTION.has(skillMd)) continue;
    const terms = report.files[skillMd] ?? [];
    if (terms.length === 0) continue;
    const file = join(dstSkills, skill, "SKILL.md");
    const { frontmatter, body } = splitFrontmatter(readFileSync(file, "utf8"));
    if (frontmatter === null) throw new Error(`${skillMd}: frontmatter not found`);
    writeFileSync(file, `---\n${frontmatter}\n---\n\n${INJECTION}\n\n${body}`);
    injected.push(skillMd);
  }

  // Core skills.
  const potetoMode = transformPotetoMode(readFileSync(join(srcSkills, "poteto-mode/SKILL.md"), "utf8"), readFileSync(templates.harness, "utf8"));
  writeFileSync(join(dstSkills, "poteto-mode/SKILL.md"), potetoMode);
  const setup = transformSetupPstack(readFileSync(join(srcSkills, "setup-pstack/SKILL.md"), "utf8"), readFileSync(templates.setup, "utf8"));
  writeFileSync(join(dstSkills, "setup-pstack/SKILL.md"), setup);

  // Agents.
  const agentsDir = join(out, "agents");
  mkdirSync(agentsDir, { recursive: true });
  for (const stale of walk(agentsDir)) rmSync(join(agentsDir, stale));
  const generated = [];
  for (const name of upstreamAgentNames(join(upstream, "agents"))) {
    const text = transformAgent(name, readFileSync(join(upstream, "agents", `${name}.md`), "utf8"), { templates: templates.agents });
    writeFileSync(join(agentsDir, `${name}.md`), text);
    generated.push(`agents/${name}.md`);
  }

  return { copied, injected, pruned, rewritten: CORE_FILES, generated };
}

/** Rebuild into a temp dir and list files that differ from `out`. Empty list = clean. */
export function checkBuild(ctx) {
  const { out } = defaultContext(ctx);
  const tmp = join(out, ".build-check");
  rmSync(tmp, { recursive: true, force: true });
  let problems = [];
  try {
    build({ ...ctx, out: tmp });
    const fresh = walk(tmp);
    for (const rel of fresh) {
      const committed = join(out, rel);
      if (!existsSync(committed)) {
        problems.push(`${rel}: missing from the committed tree (run node scripts/build.mjs)`);
      } else if (!readFileSync(committed).equals(readFileSync(join(tmp, rel)))) {
        problems.push(`${rel}: stale (run node scripts/build.mjs)`);
      }
    }
    for (const rel of ["skills/poteto-mode/SKILL.md", "skills/setup-pstack/SKILL.md", "agents/poteto-agent.md", "agents/comment-sicko.md"]) {
      if (!fresh.includes(rel)) problems.push(`${rel}: not produced by build`);
    }
  } catch (e) {
    problems = [e.message];
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return problems;
}

export function main(argv = process.argv.slice(2)) {
  const values = parseArgv(argv, { flags: ["check"] });
  if (values.check) {
    const problems = checkBuild();
    if (problems.length > 0) {
      console.error(problems.join("\n"));
      process.exit(1);
    }
    console.log("build: up to date");
    return;
  }
  const r = build();
  console.log(
    `build: ${r.copied.length} files copied, ${r.injected.length} skills pointed at the adapter, ${r.rewritten.length} core files rewritten, ${r.generated.length} agents generated${r.pruned.length ? `, ${r.pruned.length} stale files pruned` : ""}`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
