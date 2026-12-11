import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main, modelsPath, resolveRoles } from "../scripts/setup-pstack.mjs";
import { parseModelsFile } from "../scripts/lib/models.mjs";

const LIST = `provider            model                     context  max-out  thinking  images
vendor-a           alpha-3                   200K     64K      yes       no
vendor-a           alpha-3-fast              200K     64K      yes       no
vendor-b           beta-2                    150K     32K      yes       no
vendor-c           gamma-1                   100K     16K      yes       no
`;

test("--path reports <agent dir>/pstack/models.md, honoring --agent-dir", () => {
  assert.equal(modelsPath("/tmp/agent-x"), join("/tmp/agent-x", "pstack", "models.md"));
  let printed;
  main(["--path", "--agent-dir", "/tmp/agent-x"], { io: { out: (s) => (printed = s), err: () => {} } });
  assert.equal(printed, join("/tmp/agent-x", "pstack", "models.md"));
});

test("--propose prints a JSON table without writing", () => {
  const dir = mkdtempSync(join(tmpdir(), "pstack-setup-"));
  let printed;
  const result = main(["--propose", "--budget", "medium", "--models", save(LIST), "--agent-dir", dir], { io: { out: (s) => (printed = s), err: () => {} } });
  assert.equal(JSON.parse(printed).budget, "medium");
  assert.equal(result.proposed["feature, refactoring"][0], "vendor-a/alpha-3 high", "xhigh seat, one step down");
  assert.deepEqual(result.proposed["arena runners"], ["vendor-a/alpha-3 medium", "vendor-b/beta-2 medium", "vendor-c/gamma-1 high"]);
  assert.equal(result.current, null);
  assert.throws(() => readFileSync(modelsPath(dir)), /ENOENT/);
});

test("--write creates the file, keeps the user's role choice, re-levels it to the budget, and is idempotent", () => {
  const dir = mkdtempSync(join(tmpdir(), "pstack-setup-"));
  const list = save(LIST);
  const quiet = { io: { out: () => {}, err: () => {} } };
  const first = main(["--write", "--budget", "large", "--models", list, "--agent-dir", dir, "--role", "bug-fix: vendor-c/gamma-1 xhigh"], quiet);
  assert.equal(first.roles["bug-fix"][0], "vendor-c/gamma-1 xhigh");
  const text = readFileSync(modelsPath(dir), "utf8");
  assert.ok(text.includes("# defaults: 3"));
  assert.ok(text.includes("# budget: large (xhigh)"));
  assert.ok(text.includes("bug-fix: vendor-c/gamma-1 xhigh"));

  const second = main(["--write", "--budget", "medium", "--models", list, "--agent-dir", dir], quiet);
  assert.equal(second.roles["bug-fix"][0], "vendor-c/gamma-1 high", "kept id, moved level");
  assert.equal(second.roles["feature, refactoring"][0], "vendor-a/alpha-3 high");
  assert.equal(second.roles["swarm workers"][0], "vendor-a/alpha-3 medium");

  const again = main(["--write", "--budget", "keep", "--models", list, "--agent-dir", dir], quiet);
  assert.equal(again.budget, "medium");
  const relevel = (t) => t.replace(/xhigh/g, "@@").replace(/high/g, "medium").replace(/@@/g, "high").replace("# budget: large", "# budget: medium");
  assert.equal(readFileSync(modelsPath(dir), "utf8"), relevel(text));
  assert.deepEqual(again.roles["arena runners"], ["vendor-a/alpha-3 medium", "vendor-b/beta-2 medium", "vendor-c/gamma-1 high"]);
  main(["--write", "--budget", "small", "--models", list, "--agent-dir", dir], quiet);
  assert.deepEqual(parseModelsFile(readFileSync(modelsPath(dir), "utf8")).roles["arena runners"], ["vendor-a/alpha-3 low", "vendor-b/beta-2 low", "vendor-c/gamma-1 medium"], "one more step down");
});

test("--write refuses a model that is not detected unless --force", () => {
  const dir = mkdtempSync(join(tmpdir(), "pstack-setup-"));
  const quiet = { io: { out: () => {}, err: () => {} } };
  assert.throws(
    () => main(["--write", "--models", save(LIST), "--agent-dir", dir, "--role", "bug-fix: nope/x-1 high"], quiet),
    /not a detected model/,
  );
  assert.throws(() => readFileSync(modelsPath(dir)), /ENOENT/);
  const forced = main(["--write", "--models", save(LIST), "--agent-dir", dir, "--role", "bug-fix: nope/x-1 high", "--force"], quiet);
  assert.equal(forced.roles["bug-fix"][0], "nope/x-1 high");
});

test("--write rejects an unknown role and an unknown budget", () => {
  const quiet = { io: { out: () => {}, err: () => {} } };
  assert.throws(() => main(["--write", "--models", save(LIST), "--agent-dir", "/tmp/x", "--role", "hardest tasks: a/b high"], quiet), /unknown role/);
  assert.throws(() => main(["--propose", "--budget", "huge", "--models", save(LIST), "--agent-dir", "/tmp/x"], quiet), /--budget/);
});

test("resolveRoles leaves aliases alone", () => {
  const roles = resolveRoles(
    { "bug-fix": ["a/b high"] },
    { current: { roles: { "bug-fix": ["auto"] } }, roleOverrides: [], budget: { "bug-fix": "medium" } },
  );
  assert.deepEqual(roles["bug-fix"], ["auto"]);
});

function save(text) {
  const file = join(mkdtempSync(join(tmpdir(), "pstack-list-")), "models.txt");
  writeFileSync(file, text);
  return file;
}
