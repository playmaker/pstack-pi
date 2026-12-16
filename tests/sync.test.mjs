import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgv } from "../scripts/lib/args.mjs";
import { applyReport, classifyPath, makeReport, renderReportMarkdown } from "../scripts/lib/sync.mjs";
import { scanTree } from "../scripts/lib/scan.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

/**
 * A frozen snapshot of upstream pstack 0.15.51 (the core files plus a few
 * others), so these tests do not change meaning after a real sync.
 */
const BASE = join(root, "tests/fixtures/upstream-base");

/** Copy the frozen upstream snapshot into a temp dir. */
function copyUpstream() {
  const dir = mkdtempSync(join(tmpdir(), "pstack-sync-"));
  for (const rel of ["skills", "agents", "plugin.json", "LICENSE", "README.md"]) cpSync(join(BASE, rel), join(dir, rel), { recursive: true });
  return dir;
}

function mutate(after) {
  // 1. new skill directory
  mkdirSync(join(after, "skills/brand-new"), { recursive: true });
  writeFileSync(join(after, "skills/brand-new/SKILL.md"), "---\nname: brand-new\ndescription: A new one.\n---\n\nUse `Task` and cursor-fleet-kit.");
  // 2. plain wording change with a new Cursor name that the adapter already maps
  const arena = readFileSync(join(after, "skills/arena/SKILL.md"), "utf8");
  writeFileSync(join(after, "skills/arena/SKILL.md"), arena + "\nSpawn with `Task` when in doubt.\n");
  // 3. core file touched
  const pm = readFileSync(join(after, "skills/poteto-mode/SKILL.md"), "utf8");
  writeFileSync(join(after, "skills/poteto-mode/SKILL.md"), pm.replace("## Autonomy", "## Autonomy and friends"));
  // 4. license changed
  writeFileSync(join(after, "LICENSE"), "Changed license.\n");
  // 5. pure content change in an untouched-mechanism skill
  const unslop = readFileSync(join(after, "skills/unslop/SKILL.md"), "utf8");
  writeFileSync(join(after, "skills/unslop/SKILL.md"), unslop.replace("\n", "\n\n"));
  // 6. removed file
  rmSync(join(after, "skills/poteto-mode/playbooks/shipping.md"), { force: true });
  // 7. version bump
  const plugin = JSON.parse(readFileSync(join(after, "plugin.json"), "utf8"));
  plugin.version = "0.16.0";
  writeFileSync(join(after, "plugin.json"), JSON.stringify(plugin, null, 2) + "\n");
}

test("classifyChanges sorts every change into accept / adapter / transform / decision", () => {
  const before = copyUpstream();
  const after = copyUpstream();
  mutate(after);
  const report = makeReport({ beforeDir: before, afterDir: after, adapter: readFileSync(join(root, "docs/harness/pi.md"), "utf8") });
  const by = Object.fromEntries(report.items.map((i) => [i.path, i]));

  assert.equal(by["skills/brand-new/SKILL.md"].category, "decision", "a new skill needs a human look");
  assert.equal(by["skills/arena/SKILL.md"].category, "accept", "new Cursor name that is already mapped");
  assert.equal(by["skills/poteto-mode/SKILL.md"].category, "transform");
  assert.equal(by["LICENSE"].category, "decision");
  assert.equal(by["skills/unslop/SKILL.md"].category, "accept");
  assert.equal(by["skills/poteto-mode/playbooks/shipping.md"].category, "decision", "a removed file is always worth a look");
  assert.ok(report.items.some((i) => i.path === "plugin.json" && i.category === "accept"), "version-only bump is accepted");
  assert.equal(report.version.from, "0.15.51");
  assert.equal(report.version.to, "0.16.0");
  assert.equal(report.summary.decision, 3);
  assert.equal(report.summary.transform, 1);
});

test("a Cursor-looking name the scanner does not know is reported as adapter, not accept", () => {
  const before = copyUpstream();
  const after = copyUpstream();
  const arena = readFileSync(join(after, "skills/arena/SKILL.md"), "utf8");
  writeFileSync(join(after, "skills/arena/SKILL.md"), arena + "\nThen call `cursorFleetKit()` and read the cursor_fleet config. The word task is not Cursor-ish.\n");
  const report = makeReport({ beforeDir: before, afterDir: after, adapter: readFileSync(join(root, "docs/harness/pi.md"), "utf8") });
  const item = report.items.find((i) => i.path === "skills/arena/SKILL.md");
  assert.equal(item.category, "adapter");
  assert.ok(item.reasons.some((r) => r.includes("cursorFleetKit")), item.reasons.join("; "));
  assert.ok(item.reasons.some((r) => r.includes("cursor_fleet")), item.reasons.join("; "));
  assert.ok(!item.reasons.join(" ").includes("task"), "ordinary words are not flagged");
});

test("a known Cursor name with no adapter row is adapter", () => {
  const before = copyUpstream();
  const after = copyUpstream();
  const arena = readFileSync(join(after, "skills/arena/SKILL.md"), "utf8");
  writeFileSync(join(after, "skills/arena/SKILL.md"), arena + "\nThen ask AskQuestion.\n");
  const adapter = readFileSync(join(root, "docs/harness/pi.md"), "utf8").replace(/<!-- term:AskQuestion -->[\s\S]*?(?=<!-- term:)/, "");
  const report = makeReport({ beforeDir: before, afterDir: after, adapter });
  const item = report.items.find((i) => i.path === "skills/arena/SKILL.md");
  assert.equal(item.category, "adapter");
  assert.ok(item.reasons.some((r) => r.includes("AskQuestion")));
});

test("makeReport on identical trees is empty and says up to date", () => {
  const dir = copyUpstream();
  const report = makeReport({ beforeDir: dir, afterDir: dir, adapter: readFileSync(join(root, "docs/harness/pi.md"), "utf8") });
  assert.equal(report.items.length, 0);
  assert.equal(report.upToDate, true);
});

test("renderReportMarkdown lists scope and categories", () => {
  const before = copyUpstream();
  const after = copyUpstream();
  mutate(after);
  const report = makeReport({ beforeDir: before, afterDir: after, adapter: readFileSync(join(root, "docs/harness/pi.md"), "utf8") });
  const md = renderReportMarkdown(report);
  for (const s of ["0.15.51", "0.16.0", "skills/brand-new/SKILL.md", "decision", "transform", "accept"]) assert.ok(md.includes(s), s);
});

test("applyReport also refuses while an adapter item is unresolved", () => {
  const before = copyUpstream();
  const after = copyUpstream();
  const arena = readFileSync(join(after, "skills/arena/SKILL.md"), "utf8");
  writeFileSync(join(after, "skills/arena/SKILL.md"), arena + "\nThen call `cursorFleetKit()`.\n");
  const report = makeReport({ beforeDir: before, afterDir: after, adapter: readFileSync(join(root, "docs/harness/pi.md"), "utf8") });
  const repo = mkdtempSync(join(tmpdir(), "pstack-repo-"));
  mkdirSync(join(repo, "upstream"), { recursive: true });
  cpSync(BASE, join(repo, "upstream"), { recursive: true });
  cpSync(join(root, "docs"), join(repo, "docs"), { recursive: true });
  cpSync(join(root, "templates"), join(repo, "templates"), { recursive: true });
  assert.throws(() => applyReport(report, { repo, source: after }), /unresolved adapter item/);
  report.items.forEach((i) => (i.resolution = "accept"));
  assert.equal(applyReport(report, { repo, source: after, skipTests: true }).applied, true);
});

test("applyReport refuses while a decision item is unresolved and writes nothing", () => {
  const before = copyUpstream();
  const after = copyUpstream();
  mutate(after);
  const report = makeReport({ beforeDir: before, afterDir: after, adapter: readFileSync(join(root, "docs/harness/pi.md"), "utf8") });
  const repo = mkdtempSync(join(tmpdir(), "pstack-repo-"));
  mkdirSync(join(repo, "upstream"), { recursive: true });
  cpSync(BASE, join(repo, "upstream"), { recursive: true });
  assert.throws(() => applyReport(report, { repo, source: after }), /unresolved decision/);
  assert.equal(readFileSync(join(repo, "upstream/plugin.json"), "utf8").includes("0.15.51"), true);
});

test("applyReport with resolutions updates upstream, rebuilds, rescans, and is idempotent", () => {
  const before = copyUpstream();
  const after = copyUpstream();
  mutate(after);
  const adapter = readFileSync(join(root, "docs/harness/pi.md"), "utf8");
  const report = makeReport({ beforeDir: before, afterDir: after, adapter });
  for (const item of report.items) if (item.category === "decision") item.resolution = "accept";
  const repo = mkdtempSync(join(tmpdir(), "pstack-repo-"));
  mkdirSync(join(repo, "upstream"), { recursive: true });
  cpSync(BASE, join(repo, "upstream"), { recursive: true });
  cpSync(join(root, "docs"), join(repo, "docs"), { recursive: true });
  cpSync(join(root, "templates"), join(repo, "templates"), { recursive: true });
  const result = applyReport(report, { repo, source: after, skipTests: true });
  assert.equal(result.applied, true);
  assert.ok(existsSync(join(repo, "upstream/skills/brand-new/SKILL.md")));
  assert.ok(existsSync(join(repo, "skills/brand-new/SKILL.md")), "build ran");
  assert.ok(existsSync(join(repo, "agents/poteto-agent.md")));
  assert.ok(existsSync(join(repo, "reports/cursor-terms.json")), "scan ran");
  assert.ok(readFileSync(join(repo, "SYNC-LOG.md"), "utf8").includes("0.16.0"));
  assert.ok(readFileSync(join(repo, "CHANGELOG.md"), "utf8").includes("0.16.0"));
  const plugin = JSON.parse(readFileSync(join(repo, "upstream/plugin.json"), "utf8"));
  assert.equal(plugin.version, "0.16.0");

  const again = applyReport(report, { repo, source: after, skipTests: true });
  assert.equal(again.applied, false, "already at that commit");
  assert.match(again.message, /up to date/i);
});

test("parseArgv handles flags, values and repeated keys", () => {
  const v = parseArgv(["--report", "--source", "/x", "--role", "a: b", "--role", "c: d", "--budget=small"], {
    flags: ["report"],
    strings: ["source", "budget"],
    multiple: ["role"],
  });
  assert.equal(v.report, true);
  assert.equal(v.source, "/x");
  assert.equal(v.budget, "small");
  assert.deepEqual(v.role, ["a: b", "c: d"]);
  assert.throws(() => parseArgv(["--nope"], { flags: [] }), /unknown option/);
});

test("scanTree is re-exported through sync for the report", () => {
  assert.equal(typeof scanTree, "function");
});

test("an up-to-date report explains a moved monorepo HEAD and names pstack's last change", () => {
  const dir = copyUpstream();
  const report = makeReport({ beforeDir: dir, afterDir: dir, adapter: readFileSync(join(root, "docs/harness/pi.md"), "utf8") });
  const md = renderReportMarkdown({ ...report, commits: { from: "8b41f6814e682e6c", to: "65f7ce6abc" }, pstackLastChange: { hash: "aa9d1df", date: "2026-12-03" } });
  assert.ok(md.includes("Already up to date"));
  assert.ok(md.includes("monorepo HEAD moved (8b41f68 → 65f7ce6)"));
  assert.ok(md.includes("no commit touched `pstack/`"));
  assert.ok(md.includes("`aa9d1df` (2026-12-03)"));
  const plain = renderReportMarkdown({ ...report, commits: { from: "aaaaaaa", to: "aaaaaaa" } });
  assert.ok(!plain.includes("monorepo HEAD moved"), "no noise when the HEAD did not move");
});
