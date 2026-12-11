import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TERM_KEYS } from "../scripts/lib/terms.mjs";
import { assertCoverage, parseAdapter } from "../scripts/lib/adapter.mjs";

const adapterText = readFileSync(new URL("../docs/harness/pi.md", import.meta.url), "utf8");

test("parseAdapter extracts one block per term anchor", () => {
  const map = parseAdapter("intro\n<!-- term:`Task` -->\nTask maps to Agent.\n\n<!-- term:Cursor -->\nCursor means the IDE.\n");
  assert.deepEqual(Object.keys(map), ["Task", "Cursor"]);
  assert.equal(map.Task.trim(), "Task maps to Agent.");
  assert.equal(map.Cursor.trim(), "Cursor means the IDE.");
});

test("assertCoverage names the missing terms", () => {
  assert.throws(
    () => assertCoverage(["`Task`", "Cursor"], "nothing here"),
    (err) => err.message.includes("`Task`") && err.message.includes("Cursor") && err.message.includes("docs/harness/pi.md"),
  );
  assert.doesNotThrow(() => assertCoverage(["Cursor"], "<!-- term:Cursor -->\nx"));
});

test("the shipped adapter covers every scanner term", () => {
  assert.doesNotThrow(() => assertCoverage(TERM_KEYS, adapterText));
});

test("every adapter block is non-empty", () => {
  const map = parseAdapter(adapterText);
  for (const [key, body] of Object.entries(map)) {
    assert.ok(body.trim().length > 0, `empty block for ${key}`);
    assert.ok(body.trim().length >= 20, `suspiciously short block for ${key}`);
  }
});

test("the adapter never tells the model to use a Cursor-only tool as if it existed", () => {
  const map = parseAdapter(adapterText);
  for (const [key, body] of Object.entries(map)) {
    if (key === "Cursor" || key === ".cursor/") continue;
    assert.ok(!/^\s*(Use|Call|Run) `?(Task|AskQuestion)`? /m.test(body), `${key} block instructs a Cursor tool call`);
  }
});
