#!/usr/bin/env node
// Scan `upstream/` for Cursor names and write the baseline report.
//
//   node scripts/scan.mjs --out reports/cursor-terms.json
//   node scripts/scan.mjs --dir /tmp/new-upstream --diff reports/cursor-terms.json
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgv } from "./lib/args.mjs";
import { diffReports, scanTree } from "./lib/scan.mjs";

export function main(argv = process.argv.slice(2)) {
  const values = parseArgv(argv, { flags: ["quiet"], strings: ["dir", "out", "diff"] });
  if (values.dir === undefined) values.dir = "upstream";
  if (values.quiet === undefined) values.quiet = false;
  const dir = resolve(values.dir);
  const report = scanTree(dir);
  let result = { report };
  if (values.diff) {
    const baseline = JSON.parse(readFileSync(resolve(values.diff), "utf8"));
    result = { ...result, diff: diffReports(baseline, report) };
  }
  if (values.out) {
    const out = resolve(values.out);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
  }
  if (!values.quiet) console.log(JSON.stringify(result, null, 2));
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
