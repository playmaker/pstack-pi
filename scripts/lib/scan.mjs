// Scanner: which upstream files use which Cursor names.
//
// The report is the baseline `pstack-sync` diffs against. It is committed so a
// sync can tell "upstream introduced a new Cursor mechanism" from "upstream
// reworded a sentence".
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { findTerms } from "./terms.mjs";

export function walkFiles(dir, base = dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name === ".DS_Store" || name === "node_modules" || name === ".git") return [];
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walkFiles(full, base) : [relative(base, full)];
  });
}

/** Scan every `.md` under `dir`. Returns `{ upstreamCommit, files: { rel: [terms] } }`. */
export function scanTree(dir, { exts = [".md"] } = {}) {
  const manifest = join(dir, "UPSTREAM.json");
  let upstreamCommit = null;
  if (existsSync(manifest)) {
    try {
      upstreamCommit = JSON.parse(readFileSync(manifest, "utf8")).commit ?? null;
    } catch {
      upstreamCommit = null;
    }
  }
  const files = {};
  for (const rel of walkFiles(dir).sort()) {
    if (rel === "UPSTREAM.json") continue;
    if (!exts.some((e) => rel.endsWith(e))) continue;
    const terms = findTerms(readFileSync(join(dir, rel), "utf8"));
    if (terms.length > 0) files[rel] = terms;
  }
  return { upstreamCommit, files };
}

/** Compare two scan reports. Only differences are listed. */
export function diffReports(before, after) {
  const added = {};
  const removed = {};
  const newFiles = [];
  const goneFiles = [];
  const names = new Set([...Object.keys(before.files), ...Object.keys(after.files)]);
  for (const file of [...names].sort()) {
    const a = before.files[file];
    const b = after.files[file];
    if (a === undefined) {
      newFiles.push(file);
      continue;
    }
    if (b === undefined) {
      goneFiles.push(file);
      continue;
    }
    const add = b.filter((t) => !a.includes(t));
    const rem = a.filter((t) => !b.includes(t));
    if (add.length) added[file] = add;
    if (rem.length) removed[file] = rem;
  }
  return { added, removed, newFiles, goneFiles };
}
