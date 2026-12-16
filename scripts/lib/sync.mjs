// Upstream sync: import, classify, report, apply.
//
// `upstream/` is a read-only vendored copy of cursor/plugins/pstack. Nothing in
// the package edits it by hand; `importUpstream` (via `scripts/sync.mjs`) is the
// only writer. `UPSTREAM.json` pins what was imported.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";

export const UPSTREAM_REPO = "https://github.com/cursor/plugins";
export const UPSTREAM_PATH = "pstack";

// Cursor-only or binary material that has no meaning in a Pi package.
export const EXCLUDED_TOP_LEVEL = ["automations", "assets", ".cursor-plugin", ".gitignore"];

// Files `scripts/build.mjs` rewrites deterministically. A change here is a
// `transform` class, never a silent `accept`.
export const CORE_FILES = [
  "skills/poteto-mode/SKILL.md",
  "skills/setup-pstack/SKILL.md",
  "agents/poteto-agent.md",
  "agents/comment-sicko.md",
];

export function readUpstreamManifest(root) {
  const file = join(root, "upstream", "UPSTREAM.json");
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8"));
}

export function detectSource(source) {
  if (source === undefined || source === null) return { kind: "git", url: UPSTREAM_REPO, path: UPSTREAM_PATH };
  if (/^https?:\/\//.test(source) || /^git@/.test(source) || source.startsWith("git:")) {
    return { kind: "git", url: source, path: UPSTREAM_PATH };
  }
  return { kind: "local", dir: source };
}

/** Run git in `cwd`, returning trimmed stdout, or null when git is unavailable. */
function git(cwd, args) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

/**
 * Materialize the upstream pstack folder from `source` into a local directory.
 * For a local source this is the directory itself; for git it is a shallow,
 * sparse checkout under `workDir`.
 */
export async function materializeSource(source, workDir) {
  const detected = detectSource(source);
  if (detected.kind === "local") {
    if (!existsSync(join(detected.dir, "plugin.json"))) {
      throw new Error(`local source ${detected.dir} does not look like pstack (no plugin.json)`);
    }
    return { ...detected, dir: detected.dir };
  }
  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(dirname(workDir), { recursive: true });
  const run = (args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  run(["clone", "--depth", "1", "--filter=blob:none", "--sparse", detected.url, workDir]);
  run(["-C", workDir, "sparse-checkout", "set", detected.path]);
  // The monorepo HEAD moves whenever any plugin changes. Deepen (cheap with
  // blob:none) until history reaches the last commit that touched pstack, so
  // the report can tell "HEAD moved" from "pstack changed". A depth-1 clone
  // answers any path query with HEAD itself, so deepen before trusting it.
  const head = () => git(workDir, ["rev-parse", "HEAD"]);
  for (const depth of [300, 1500]) {
    try {
      run(["-C", workDir, "fetch", "--quiet", "--deepen=" + depth]);
    } catch {
      break;
    }
    const last = lastPathCommit(workDir, detected.path);
    const touchedHead = git(workDir, ["show", "-s", "--format=%h", "HEAD", "--", detected.path]);
    if (last && (last.hash !== head()?.slice(0, last.hash.length) || touchedHead)) break;
  }
  return { ...detected, dir: join(workDir, detected.path) };
}

/** Short hash + date of the last commit touching `path` in the repo at `repoDir`, or null. */
export function lastPathCommit(repoDir, path) {
  const line = git(repoDir, ["log", "-1", "--format=%h %ad", "--date=short", "--", path]);
  if (!line) return null;
  const [hash, date] = line.split(" ");
  return { hash, date };
}

export function sourceMeta(srcDir, detected) {
  const root = git(dirname(srcDir), ["rev-parse", "--show-toplevel"]);
  const commit = root ? git(root, ["rev-parse", "HEAD"]) : null;
  const lastTouch = root ? git(root, ["log", "-1", "--format=%H", "--", relative(root, srcDir)]) : null;
  const plugin = JSON.parse(readFileSync(join(srcDir, "plugin.json"), "utf8"));
  return {
    repo: detected.kind === "git" ? detected.url : null,
    path: detected.kind === "git" ? detected.path : null,
    localSource: detected.kind === "local" ? detected.dir : null,
    commit,
    lastTouch: lastTouch ?? null,
    version: plugin.version,
    syncedAt: new Date().toISOString(),
  };
}

function walk(dir, base = dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name === ".DS_Store" || name === "node_modules" || name === ".git") return [];
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full, base) : [relative(base, full)];
  });
}

/**
 * Copy `srcDir` (a pstack folder) into `destDir`, dropping `EXCLUDED_TOP_LEVEL`
 * and writing `UPSTREAM.json`. Returns the list of files written.
 */
export function importUpstream(srcDir, destDir, meta) {
  const keep = walk(srcDir).filter((rel) => !EXCLUDED_TOP_LEVEL.includes(rel.split(/[\\/]/)[0]));
  rmSync(destDir, { recursive: true, force: true });
  for (const rel of keep) {
    const target = join(destDir, rel);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(srcDir, rel), target);
  }
  writeFileSync(join(destDir, "UPSTREAM.json"), JSON.stringify(meta, null, 2) + "\n");
  return keep.sort();
}

/** Relative paths of every file under `dir`, excluding UPSTREAM.json. */
export function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return walk(dir)
    .filter((rel) => rel !== "UPSTREAM.json")
    .sort();
}

export function readIfExists(file) {
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}

/** `true` when the top-level segment of `rel` is excluded from the vendored tree. */
export const isExcluded = (rel) => EXCLUDED_TOP_LEVEL.includes(rel.split(/[\\/]/)[0]);

/** Compare two file trees by content, ignoring excluded top-level folders. Returns added/removed/changed paths. */
export function diffTrees(beforeDir, afterDir) {
  const before = new Set(listFiles(beforeDir).filter((p) => !isExcluded(p)));
  const after = new Set(listFiles(afterDir).filter((p) => !isExcluded(p)));
  const added = [...after].filter((p) => !before.has(p));
  const removed = [...before].filter((p) => !after.has(p));
  const changed = [...after].filter((p) => {
    if (!before.has(p)) return false;
    const a = readFileSync(join(beforeDir, p));
    const b = readFileSync(join(afterDir, p));
    return !a.equals(b);
  });
  return { added, removed, changed };
}

// ---- classify / report / apply -------------------------------------------------

import { scanTree, diffReports } from "./scan.mjs";
import { parseAdapter } from "./adapter.mjs";
import { TERMS, unknownCursorNames } from "./terms.mjs";
import { build as buildPackage } from "../build.mjs";

const SKILL_MD = /^skills\/[^/]+\/SKILL\.md$/;

/**
 * Sort one changed path into a category.
 *   accept    - content only, or a Cursor name the adapter already maps
 *   adapter   - the file now uses a Cursor name that has no adapter row
 *   transform - a core file the build rewrites; the transform may need an update
 *   decision  - new/removed skill, removed file, LICENSE
 */
export function classifyPath(path, kind, { newTerms = [], unknown = [], anchored = new Set() }) {
  const reasons = [];
  let category = "accept";
  if (kind === "removed") {
    category = "decision";
    reasons.push("file removed upstream; other pstack files may still link to it");
  } else if (CORE_FILES.includes(path) || path.startsWith("agents/")) {
    category = "transform";
    reasons.push(`core file; scripts/transforms rewrites it, so the rewrite may need an update`);
  } else if (SKILL_MD.test(path) && kind === "added") {
    category = "decision";
    reasons.push("new skill: confirm it is wanted, ships with its references, and is not Cursor-only");
  } else if (path === "LICENSE") {
    category = "decision";
    reasons.push("license text changed");
  } else if (path === "plugin.json") {
    reasons.push("manifest changed");
  }
  const unmapped = newTerms.filter((t) => !anchored.has(t.replace(/`/g, "")));
  if (unknown.length > 0) {
    if (category !== "decision") category = "adapter";
    reasons.unshift(`Cursor-looking name(s) the scanner does not know: ${unknown.join(", ")}. Add a TERMS entry and decide the mapping.`);
  }
  if (unmapped.length > 0) {
    if (category !== "decision") category = "adapter";
    reasons.unshift(`new Cursor name(s) with no row in docs/harness/pi.md: ${unmapped.join(", ")}`);
  } else if (newTerms.length > 0) {
    reasons.push(`new Cursor name(s), already mapped: ${newTerms.join(", ")}`);
  }
  if (reasons.length === 0) reasons.push(kind === "added" ? "new file, no Cursor names" : "content change, no new Cursor names");
  return { path, kind, category, reasons, resolution: undefined };
}

function readMeta(dir) {
  const file = join(dir, "UPSTREAM.json");
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/** HEAD commit of the git repo that contains `dir`, or null. */
function gitCommit(dir) {
  const top = gitTop(dir);
  return top ? git(top, ["rev-parse", "HEAD"]) : null;
}

function gitTop(dir) {
  return git(dir, ["rev-parse", "--show-toplevel"]);
}

function safeRead(file) {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

function pluginVersion(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, "plugin.json"), "utf8")).version ?? null;
  } catch {
    return null;
  }
}

/** Build the full report for a before/after pair of upstream trees. */
export function makeReport({ beforeDir, afterDir, adapter, terms = TERMS, beforeMeta = null, afterMeta = null }) {
  const beforeScan = scanTree(beforeDir);
  const afterScan = scanTree(afterDir);
  const scanDiff = diffReports(beforeScan, afterScan);
  const { added, removed, changed } = diffTrees(beforeDir, afterDir);
  const anchored = new Set(Object.keys(parseAdapter(adapter)));

  const hits = (dir, path) => {
    const text = safeRead(join(dir, path));
    return text === null ? null : terms.filter((t) => t.re.test(text)).map((t) => t.key);
  };
  const unknowns = (dir, path) => {
    const text = safeRead(join(dir, path));
    return text === null ? [] : unknownCursorNames(text);
  };
  const items = [];
  for (const path of added) {
    items.push(classifyPath(path, "added", { newTerms: hits(afterDir, path) ?? [], unknown: unknowns(afterDir, path), anchored }));
  }
  for (const path of removed) items.push(classifyPath(path, "removed", { anchored }));
  for (const path of changed) {
    const before = hits(beforeDir, path) ?? [];
    const after = hits(afterDir, path) ?? [];
    const knownBefore = new Set(unknowns(beforeDir, path));
    items.push(
      classifyPath(path, "changed", {
        newTerms: after.filter((t) => !before.includes(t)),
        unknown: unknowns(afterDir, path).filter((u) => !knownBefore.has(u)),
        anchored,
      }),
    );
  }
  items.sort((a, b) => a.path.localeCompare(b.path));

  const b = beforeMeta ?? readMeta(beforeDir);
  const a = afterMeta ?? readMeta(afterDir);
  const commitOf = (dir, meta) => meta?.commit ?? gitCommit(dir);
  const lastChange = afterMeta?.lastTouchCommit ?? lastPathCommit(gitTop(afterDir) ?? afterDir, relative(gitTop(afterDir) ?? afterDir, afterDir)) ?? null;
  const summary = { accept: 0, adapter: 0, transform: 0, decision: 0 };
  for (const i of items) summary[i.category] += 1;
  return {
    upToDate: items.length === 0,
    version: { from: b?.version ?? pluginVersion(beforeDir), to: a?.version ?? pluginVersion(afterDir) },
    commits: { from: commitOf(beforeDir, b), to: commitOf(afterDir, a) },
    pstackLastChange: lastChange,
    items,
    summary,
    scanDiff,
  };
}

export function renderReportMarkdown(report) {
  const lines = [];
  lines.push(`# pstack upstream sync report`, ``);
  lines.push(`- Upstream version: ${report.version.from ?? "?"} → **${report.version.to ?? "?"}**`);
  if (report.commits?.to) lines.push(`- Upstream commit: \`${report.commits.to.slice(0, 7)}\``);
  else lines.push("- Upstream commit: unknown (local source without git); the version identifies the sync");
  lines.push(`- Changed files: ${report.items.length} (${report.summary.accept} accept, ${report.summary.adapter} adapter, ${report.summary.transform} transform, ${report.summary.decision} decision)`, ``);
  const last = report.pstackLastChange;
  if (report.upToDate) {
    lines.push(`Already up to date. Nothing to apply.`);
    if (report.commits?.from && report.commits?.to && report.commits.from !== report.commits.to) {
      lines.push("");
      lines.push(
        `The monorepo HEAD moved (${report.commits.from.slice(0, 7)} → ${report.commits.to.slice(0, 7)}), but no commit touched \`pstack/\`: its last change is ${last ? `\`${last.hash}\` (${last.date})` : "unknown"}. Other plugins in cursor/plugins changed, not pstack.`,
      );
    }
    return lines.join("\n") + "\n";
  }
  const groups = [["decision", "Needs your decision"], ["adapter", "Needs an adapter row"], ["transform", "Core file changed"], ["accept", "Accepted automatically"]];
  for (const [cat, title] of groups) {
    const group = report.items.filter((i) => i.category === cat);
    if (group.length === 0) continue;
    lines.push(`## ${title} (${group.length})`, ``);
    for (const i of group) {
      lines.push(`- \`${i.path}\` (${i.kind})${i.resolution ? ` — ${i.resolution}` : ""}`);
      for (const r of i.reasons) lines.push(`  - ${r}`);
    }
    lines.push(``);
  }
  lines.push(`## What apply will do`, ``);
  lines.push("1. Replace `upstream/` with the new pstack tree and update `UPSTREAM.json`.");
  lines.push("2. Run `node scripts/build.mjs` (regenerates `skills/` and `agents/`).");
  lines.push("3. Run `node scripts/scan.mjs --out reports/cursor-terms.json`.");
  lines.push("4. Run the test suite, then append one row each to `SYNC-LOG.md` and `CHANGELOG.md`.");
  lines.push("5. Leave the working tree for you to review and commit.");
  return lines.join("\n") + "\n";
}

/**
 * Apply a confirmed report. Refuses while any `decision` item has no
 * `resolution`. Returns `{ applied: false, message }` when already current.
 */
export function applyReport(report, { repo, source, skipTests = false, log = () => {} }) {
  const unresolved = report.items.filter((i) => (i.category === "decision" || i.category === "adapter") && !i.resolution);
  if (unresolved.length > 0) {
    throw new Error(
      `unresolved ${[...new Set(unresolved.map((i) => i.category))].join("/")} item(s): ${unresolved.map((i) => i.path).join(", ")}. Set each item's resolution (accept or skip) first.`,
    );
  }
  const current = readUpstreamManifest(repo);
  const targetCommit = report.commits?.to ?? null;
  const sameCommit = Boolean(targetCommit && current?.commit === targetCommit);
  const sameTree = Object.values(diffTrees(join(repo, "upstream"), source)).every((list) => list.length === 0);
  if (sameCommit || sameTree) {
    return { applied: false, message: "Upstream is already up to date." };
  }
  if (!existsSync(join(source, "plugin.json"))) throw new Error(`source ${source} is not a pstack tree (no plugin.json)`);

  const srcMeta = readMeta(source);
  const meta = {
    repo: srcMeta?.repo ?? UPSTREAM_REPO,
    path: srcMeta?.path ?? UPSTREAM_PATH,
    localSource: srcMeta?.localSource ?? source,
    commit: targetCommit ?? srcMeta?.commit ?? null,
    lastTouch: targetCommit ?? srcMeta?.lastTouch ?? null,
    version: report.version.to ?? pluginVersion(source),
    syncedAt: new Date().toISOString(),
  };
  importUpstream(source, join(repo, "upstream"), meta);
  log("upstream/ replaced");

  const adapterPath = join(repo, "docs/harness/pi.md");
  const ctx = {
    upstream: join(repo, "upstream"),
    out: repo,
    adapter: safeRead(adapterPath),
    adapterPath,
    templates: {
      harness: join(repo, "templates/poteto-mode-harness.md"),
      setup: join(repo, "templates/setup-pstack.pi.md"),
      agents: { "poteto-agent.pi.md": join(repo, "templates/poteto-agent.pi.md") },
    },
  };
  buildPackage(ctx);
  log("skills/ and agents/ rebuilt");

  const scan = scanTree(join(repo, "upstream"));
  mkdirSync(join(repo, "reports"), { recursive: true });
  writeFileSync(join(repo, "reports/cursor-terms.json"), JSON.stringify(scan, null, 2) + "\n");
  log("reports/cursor-terms.json refreshed");

  if (!skipTests) {
    const tests = readdirSync(join(repo, "tests"))
      .filter((f) => f.endsWith(".test.mjs"))
      .map((f) => join(repo, "tests", f));
    execFileSync(process.execPath, ["--test", ...tests], { cwd: repo, stdio: "inherit" });
    log("tests passed");
  }

  appendSyncLog(repo, report);
  appendChangelog(repo, report);
  return { applied: true, message: `Applied upstream pstack ${report.version.from ?? "?"} → ${report.version.to ?? "?"}. Review the working tree, then commit.` };
}

function appendSyncLog(repo, report) {
  const file = join(repo, "SYNC-LOG.md");
  const header = "# Sync log\n\nEach run of `pstack-sync` against [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack), newest first.\n\n| Date | Upstream | Result |\n|---|---|---|\n";
  const where = report.commits?.to ? ` @ \`${report.commits.to.slice(0, 7)}\`` : " (local source)";
  const row = `| ${new Date().toISOString().slice(0, 10)} | ${report.version.to ?? "?"}${where} | ${report.items.length} changed file(s): ${report.summary.accept} accepted, ${report.summary.adapter} adapter, ${report.summary.transform} transform, ${report.summary.decision} decision. |\n`;
  writeFileSync(file, (existsSync(file) ? readFileSync(file, "utf8") : header) + row);
}

function appendChangelog(repo, report) {
  const file = join(repo, "CHANGELOG.md");
  const header = "# Changelog\n\nChanges to the Pi package. Upstream pstack content is vendored; this log records syncs and package work.\n\n## [Unreleased]\n";
  const ref = report.commits?.to ? ` (\`${report.commits.to.slice(0, 7)}\`)` : "";
  const bullet = `- Synced upstream pstack ${report.version.from ?? "?"} → **${report.version.to ?? "?"}**${ref}: ${report.summary.accept} accepted, ${report.summary.adapter} adapter, ${report.summary.transform} transform, ${report.summary.decision} decision.`;
  let existing = existsSync(file) ? readFileSync(file, "utf8") : header;
  const m = existing.match(/^## \[Unreleased\]\s*$/m);
  if (m) {
    const at = m.index + m[0].length;
    existing = existing.slice(0, at) + "\n\n" + bullet + existing.slice(at).replace(/^\n+/, "\n");
  } else {
    existing = existing.trimEnd() + "\n\n" + bullet + "\n";
  }
  writeFileSync(file, existing);
}
