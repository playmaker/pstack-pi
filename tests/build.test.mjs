import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, checkBuild, INJECTION } from "../scripts/build.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const real = (p) => readFileSync(join(root, p), "utf8");

/** A small upstream tree: the three core files verbatim plus two plain skills. */
function miniUpstream() {
  const dir = mkdtempSync(join(tmpdir(), "pstack-build-"));
  for (const rel of ["skills/poteto-mode", "skills/setup-pstack", "skills/how", "skills/clean", "agents"]) {
    mkdirSync(join(dir, rel), { recursive: true });
  }
  cpSync(join(root, "upstream/skills/poteto-mode"), join(dir, "skills/poteto-mode"), { recursive: true });
  writeFileSync(join(dir, "skills/setup-pstack/SKILL.md"), real("upstream/skills/setup-pstack/SKILL.md"));
  cpSync(join(root, "upstream/skills/how"), join(dir, "skills/how"), { recursive: true });
  writeFileSync(join(dir, "skills/clean/SKILL.md"), "---\nname: clean\ndescription: Write less code and prove it.\n---\n\nWrite less code.\n");
  cpSync(join(root, "upstream/agents"), join(dir, "agents"), { recursive: true });
  writeFileSync(join(dir, "UPSTREAM.json"), JSON.stringify({ commit: "deadbeef", version: "0.0.0-test" }));
  return dir;
}

const ctx = () => ({
  templates: {
    harness: join(root, "templates/poteto-mode-harness.md"),
    setup: join(root, "templates/setup-pstack.pi.md"),
    agents: { "poteto-agent.pi.md": join(root, "templates/poteto-agent.pi.md") },
  },
  adapter: real("docs/harness/pi.md"),
});

test("build copies skills verbatim except core files, injects only into skills with Cursor names", () => {
  const up = miniUpstream();
  const out = mkdtempSync(join(tmpdir(), "pstack-out-"));
  const result = build({ upstream: up, out, ...ctx() });
  assert.equal(readFileSync(join(out, "skills/clean/SKILL.md"), "utf8"), "---\nname: clean\ndescription: Write less code and prove it.\n---\n\nWrite less code.\n");
  assert.ok(!readFileSync(join(out, "skills/clean/SKILL.md"), "utf8").includes(INJECTION), "clean skill gets no injection");
  const how = readFileSync(join(out, "skills/how/SKILL.md"), "utf8");
  assert.ok(how.includes(INJECTION), "how uses Cursor names, gets the injection");
  assert.ok(how.indexOf(INJECTION) < how.indexOf("\n# "), "injection sits between frontmatter and the first heading");
  const stripped = how.replace(INJECTION + "\n\n", "");
  assert.equal(stripped, real("upstream/skills/how/SKILL.md"), "apart from the injection, byte-identical");
  assert.deepEqual(result.injected.sort(), ["skills/how/SKILL.md"]);
  assert.ok(!readFileSync(join(out, "skills/poteto-mode/SKILL.md"), "utf8").includes(INJECTION), "poteto-mode gets the Harness section instead");
  assert.ok(readFileSync(join(out, "skills/poteto-mode/SKILL.md"), "utf8").includes("## Harness"));
  assert.ok(!readFileSync(join(out, "skills/setup-pstack/SKILL.md"), "utf8").includes(INJECTION), "setup-pstack is Pi-native");
  assert.ok(readFileSync(join(out, "skills/setup-pstack/SKILL.md"), "utf8").includes("setup-pstack.mjs --propose"));
});

test("build generates the two role agents and preserves executable bits on skill scripts", () => {
  const up = miniUpstream();
  mkdirSync(join(up, "skills/poteto-mode/scripts"), { recursive: true });
  writeFileSync(join(up, "skills/poteto-mode/scripts/run.sh"), "#!/bin/sh\necho hi\n", { mode: 0o755 });
  const out = mkdtempSync(join(tmpdir(), "pstack-out-"));
  build({ upstream: up, out, ...ctx() });
  assert.deepEqual(_readdir(join(out, "agents")).sort(), ["comment-sicko.md", "poteto-agent.md"]);
  assert.ok(statSync(join(out, "skills/poteto-mode/scripts/run.sh")).mode & 0o111, "executable bit kept");
});

test("build is idempotent and keeps a hand-written skill that upstream does not ship", () => {
  const up = miniUpstream();
  const out = mkdtempSync(join(tmpdir(), "pstack-out-"));
  mkdirSync(join(out, "skills/pstack-sync"), { recursive: true });
  writeFileSync(join(out, "skills/pstack-sync/SKILL.md"), "---\nname: pstack-sync\n---\nhand written\n");
  build({ upstream: up, out, ...ctx() });
  const first = snapshot(out);
  build({ upstream: up, out, ...ctx() });
  assert.deepEqual(snapshot(out), first);
  assert.equal(readFileSync(join(out, "skills/pstack-sync/SKILL.md"), "utf8"), "---\nname: pstack-sync\n---\nhand written\n");
});

test("build prunes generated files and skills that upstream no longer has, but keeps hand-written skills", () => {
  const up = miniUpstream();
  const out = mkdtempSync(join(tmpdir(), "pstack-out-"));
  build({ upstream: up, out, ...ctx() });
  writeFileSync(join(out, "skills/how/stale.md"), "old\n");
  mkdirSync(join(out, "skills/gone-skill"), { recursive: true });
  writeFileSync(join(out, "skills/gone-skill/SKILL.md"), "old\n");
  mkdirSync(join(out, "skills/pstack-sync"), { recursive: true });
  writeFileSync(join(out, "skills/pstack-sync/SKILL.md"), "hand\n");
  const r = build({ upstream: up, out, ...ctx() });
  assert.ok(!existsSync(join(out, "skills/how/stale.md")));
  assert.ok(!existsSync(join(out, "skills/gone-skill")));
  assert.ok(existsSync(join(out, "skills/pstack-sync/SKILL.md")));
  assert.ok(r.pruned.some((p) => p === "skills/gone-skill/"));
});

test("checkBuild reports drift and passes on a fresh build", () => {
  const up = miniUpstream();
  const out = mkdtempSync(join(tmpdir(), "pstack-out-"));
  build({ upstream: up, out, ...ctx() });
  assert.deepEqual(checkBuild({ upstream: up, out, ...ctx() }), []);
  writeFileSync(join(out, "skills/clean/SKILL.md"), "edited by hand\n");
  assert.ok(existsSync(join(out, "agents/poteto-agent.md")));
  const drift = checkBuild({ upstream: up, out, ...ctx() });
  assert.ok(drift.some((d) => d.includes("skills/clean/SKILL.md")), drift.join("\n"));
});

test("checkBuild fails when the adapter lacks a term", () => {
  const up = miniUpstream();
  const out = mkdtempSync(join(tmpdir(), "pstack-out-"));
  build({ upstream: up, out, ...ctx() });
  const drift = checkBuild({ upstream: up, out, ...ctx(), adapter: "<!-- term:Cursor -->\nonly one" });
  assert.ok(drift.some((d) => d.includes("docs/harness/pi.md")), drift.join("\n"));
});

import { readdirSync as _readdir } from "node:fs";

function snapshot(out) {
  const files = [];
  const walk = (d) => {
    for (const n of _readdir(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else files.push([p.slice(out.length), readFileSync(p, "utf8")]);
    }
  };
  walk(out);
  return files;
}
