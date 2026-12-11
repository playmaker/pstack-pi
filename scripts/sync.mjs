#!/usr/bin/env node
// pstack-sync backend.
//
//   node scripts/sync.mjs --report [--source <dir|git-url>] [--out reports/sync/report.json]
//       Compare upstream/ with the latest cursor/plugins/pstack (or a local
//       checkout). Writes nothing outside tmp/ (git-ignored). Exit 0 when up
//       to date, 2 when there is something to review.
//
//   node scripts/sync.mjs --apply <report.json> [--resolve <path>=accept|skip ...]
//       Apply a report after the user confirmed it. Refuses unresolved decisions.
//
//   node scripts/sync.mjs --init <dir>
//       First import of a local pstack tree into upstream/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgv } from "./lib/args.mjs";
import { adapterPath, ROOT } from "./lib/paths.mjs";
import { applyReport, importUpstream, makeReport, materializeSource, readUpstreamManifest, renderReportMarkdown, sourceMeta } from "./lib/sync.mjs";

export async function main(argv = process.argv.slice(2), { io = { out: console.log, err: console.error } } = {}) {
  const values = parseArgv(argv, {
    flags: ["report", "markdown", "quiet"],
    strings: ["source", "out", "apply", "init"],
    multiple: ["resolve"],
  });

  if (values.init) {
    const detected = { kind: "local", dir: resolve(values.init) };
    const meta = sourceMeta(detected.dir, detected);
    const files = importUpstream(detected.dir, join(ROOT, "upstream"), meta);
    io.out(`imported ${files.length} files from ${detected.dir} (pstack ${meta.version} @ ${(meta.commit ?? "").slice(0, 7)})`);
    return 0;
  }

  if (values.apply) {
    const report = JSON.parse(readFileSync(resolve(values.apply), "utf8"));
    for (const spec of values.resolve ?? []) {
      const [path, resolution] = spec.split("=");
      const item = report.items.find((i) => i.path === path);
      if (!item) throw new Error(`--resolve: no item for ${path}`);
      if (!["accept", "skip"].includes(resolution)) throw new Error(`--resolve: resolution must be accept or skip`);
      item.resolution = resolution;
    }
    const source = report.workDir ?? values.source;
    if (!source || !existsSync(join(source, "plugin.json"))) {
      throw new Error("the report's source checkout is gone; re-run --report first");
    }
    const result = applyReport(report, { repo: ROOT, source, log: (m) => !values.quiet && io.out(m) });
    io.out(result.message);
    return result.applied ? 0 : 0;
  }

  if (values.report) {
    const workDir = join(ROOT, "tmp", "sync-src");
    const src = await materializeSource(values.source, workDir);
    const report = makeReport({
      beforeDir: join(ROOT, "upstream"),
      afterDir: src.dir,
      adapter: readFileSync(adapterPath, "utf8"),
      beforeMeta: readUpstreamManifest(ROOT),
      afterMeta: sourceMeta(src.dir, src),
    });
    report.workDir = src.kind === "local" ? src.dir : join(workDir, src.path);
    report.generatedAt = new Date().toISOString();
    const out = resolve(values.out ?? "tmp/sync/report.json");
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
    const md = renderReportMarkdown(report);
    writeFileSync(out.replace(/\.json$/, ".md"), md);
    if (!values.quiet) io.out(values.markdown || !values.out ? md : `report written to ${out}\n\n${md}`);
    io.out(`\nreport: ${out}`);
    return report.upToDate ? 0 : 2;
  }

  throw new Error("pass --report, --apply <report.json>, or --init <dir>");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // `main` is async only for --report; keep the CLI synchronous-looking.
  main().then(
    (code) => {
      if (code) process.exitCode = code;
    },
    (e) => {
      console.error(e.message);
      process.exit(1);
    },
  );
}
