import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanTree, diffReports } from "../scripts/lib/scan.mjs";

function makeTree() {
  const root = mkdtempSync(join(tmpdir(), "pstack-scan-"));
  mkdirSync(join(root, "skills", "arena"), { recursive: true });
  mkdirSync(join(root, "skills", "clean"), { recursive: true });
  mkdirSync(join(root, "skills", "poteto-mode", "playbooks"), { recursive: true });
  writeFileSync(join(root, "skills", "arena", "SKILL.md"), "Spawn with `Task`, subagent_type: generalPurpose.");
  writeFileSync(join(root, "skills", "clean", "SKILL.md"), "Write less code. Prove it on the real surface.");
  writeFileSync(join(root, "skills", "poteto-mode", "SKILL.md"), "---\nname: poteto-mode\n---\nUse /loop and Bugbot.");
  writeFileSync(join(root, "skills", "poteto-mode", "playbooks", "shipping.md"), "Land via GitHub; cloud agent may open the PR.");
  writeFileSync(join(root, "skills", "arena", "notes.txt"), "`Task` in a non-markdown file is ignored.");
  return root;
}

test("scanTree reports terms per markdown file, relative to the root", () => {
  const report = scanTree(makeTree());
  assert.deepEqual(Object.keys(report.files).sort(), [
    "skills/arena/SKILL.md",
    "skills/poteto-mode/SKILL.md",
    "skills/poteto-mode/playbooks/shipping.md",
  ]);
  assert.deepEqual(report.files["skills/arena/SKILL.md"], ["`Task`", "generalPurpose"]);
  assert.ok(report.files["skills/poteto-mode/playbooks/shipping.md"].includes("Cursor-only features"));
  assert.equal(report.upstreamCommit, null);
});

test("scanTree records the upstream commit when UPSTREAM.json is present", () => {
  const root = makeTree();
  writeFileSync(join(root, "UPSTREAM.json"), JSON.stringify({ commit: "abc123" }));
  assert.equal(scanTree(root).upstreamCommit, "abc123");
});

test("diffReports reports added and removed terms per file plus new and gone files", () => {
  const before = { files: { "a.md": ["`Task`", "Claude Code"], "gone.md": ["Cursor"] } };
  const after = { files: { "a.md": ["`Task`", "Cursor-only features"], "new.md": [] } };
  const d = diffReports(before, after);
  assert.deepEqual(d.added, { "a.md": ["Cursor-only features"] });
  assert.deepEqual(d.removed, { "a.md": ["Claude Code"] });
  assert.deepEqual(d.newFiles, ["new.md"]);
  assert.deepEqual(d.goneFiles, ["gone.md"]);
});
