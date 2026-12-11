import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LADDER,
  budgetSteps,
  familyOf,
  moveLevel,
  parseListModels,
  parseModelsFile,
  proposeDefaults,
  renderModelsFile,
  validateRoles,
} from "../scripts/lib/models.mjs";

const SAMPLE = `provider            model                     context  max-out  thinking  images
custom-gpt-yasoll   gpt-5.6-luna              872K     32.8K    yes       no
custom-gpt-yasoll   gpt-5.6-sol               872K     32.8K    yes       no
deepseek            deepseek-flash            1M       384K     yes       yes
deepseek            deepseek-v4-pro           1M       384K     yes       no
custom-my-qianwen   qwen3.8-max               100M     131.1K   yes       no
minimax-cn          MiniMax-M2.7              204.8K   131.1K   yes       no
minimax-cn          MiniMax-M2.7-highspeed    204.8K   131.1K   yes       no
custom-qianwen      qwen3.8-max               128K     4.1K     no        no
`;

test("parseListModels reads the pi --list-models table", () => {
  const models = parseListModels(SAMPLE);
  assert.equal(models.length, 8);
  assert.deepEqual(models[0], {
    provider: "custom-gpt-yasoll",
    model: "gpt-5.6-luna",
    id: "custom-gpt-yasoll/gpt-5.6-luna",
    context: "872K",
    maxOut: "32.8K",
    thinking: true,
    images: false,
  });
  assert.equal(models.at(-1).thinking, false);
  assert.deepEqual(parseListModels(""), []);
  assert.deepEqual(parseListModels("garbage\nlines only"), []);
});

test("ladder moves and clamps", () => {
  assert.deepEqual(LADDER, ["xhigh", "high", "medium", "low"]);
  assert.equal(budgetSteps("large"), 0);
  assert.equal(budgetSteps("medium"), 1);
  assert.equal(budgetSteps("small"), 2);
  assert.equal(moveLevel("xhigh", 0), "xhigh");
  assert.equal(moveLevel("xhigh", 1), "high");
  assert.equal(moveLevel("xhigh", 2), "medium");
  assert.equal(moveLevel("high", 2), "low");
  assert.equal(moveLevel("low", 2), "low", "never below the ladder");
});

test("familyOf groups variants of one model and keeps the provider as vendor", () => {
  assert.equal(familyOf("minimax-cn", "MiniMax-M2.7-highspeed"), "minimax-cn/MiniMax-M2.7");
  assert.equal(familyOf("minimax-cn", "MiniMax-M2.7"), "minimax-cn/MiniMax-M2.7");
  assert.equal(familyOf("custom-gpt-yasoll", "gpt-5.6-sol"), "custom-gpt-yasoll/gpt-5.6-sol");
  assert.notEqual(familyOf("custom-gpt-yasoll", "gpt-5.6-sol"), familyOf("deepseek", "deepseek-v4-pro"));
});

test("proposeDefaults fills every role, prefers thinking models, and seats a different vendor in the panel", () => {
  const models = parseListModels(SAMPLE);
  const { roles, notes } = proposeDefaults(models, { budget: "large" });
  assert.deepEqual(
    Object.keys(roles).sort(),
    [
      "arena cross-judge pool",
      "arena runners",
      "bug-fix",
      "feature, refactoring",
      "hillclimb",
      "interrogate reviewers",
      "judgment and prose",
      "perf-issue",
      "swarm workers",
    ].sort(),
  );
  const all = Object.values(roles).flat();
  assert.ok(all.length >= 12);
  for (const v of all) {
    const [id, level] = v.split(" ");
    assert.ok(models.some((m) => m.id === id), `${id} is detected`);
    assert.ok(LADDER.includes(level), `${level} is on the ladder`);
    assert.ok(!/claude-|gemini-|gpt-.*-(xhigh|fast)/.test(v), `${v} is not a Cursor slug`);
  }
  const vendors = new Set(roles["arena runners"].map((v) => v.split("/")[0]));
  assert.ok(vendors.size >= 2, "panel seats more than one vendor when available");
  assert.ok(roles["feature, refactoring"][0].endsWith(" xhigh"));
  assert.ok(roles["swarm workers"][0].endsWith(" high"));
  assert.ok(!roles["feature, refactoring"][0].startsWith("custom-qianwen/"), "non-thinking model is not the primary");
});

test("proposeDefaults lowers every seat with the budget and never exceeds xhigh", () => {
  const models = parseListModels(SAMPLE);
  const { roles: small } = proposeDefaults(models, { budget: "small" });
  for (const v of Object.values(small).flat()) {
    const level = v.split(" ").at(-1);
    assert.ok(["medium", "low"].includes(level), `${v} at small`);
  }
});

test("a single vendor still produces a panel, with one vendor", () => {
  const models = parseListModels(SAMPLE).filter((m) => m.provider === "minimax-cn");
  const { roles, notes } = proposeDefaults(models, { budget: "large" });
  assert.equal(roles["arena runners"].length, 3);
  assert.ok(roles["arena runners"].every((v) => v.startsWith("minimax-cn/")));
});

test("parseModelsFile and renderModelsFile round-trip", () => {
  const text = renderModelsFile(
    {
      "feature, refactoring": ["minimax-cn/MiniMax-M2.7 xhigh"],
      "arena runners": ["deepseek/deepseek-v4-pro high", "minimax-cn/MiniMax-M2.7 high", "inherit-parent"],
      "bug-fix": ["auto"],
    },
    "large",
  );
  assert.ok(text.includes("# defaults: 3"));
  assert.ok(text.includes("# budget: large (xhigh)"));
  assert.ok(!text.includes("alwaysApply"));
  const parsed = parseModelsFile(text);
  assert.equal(parsed.budget, "large");
  assert.equal(parsed.defaults, "3");
  assert.deepEqual(parsed.roles["arena runners"], ["deepseek/deepseek-v4-pro high", "minimax-cn/MiniMax-M2.7 high", "inherit-parent"]);
  assert.deepEqual(parsed.roles["bug-fix"], ["auto"]);
});

test("parseModelsFile migrates nothing from Cursor files because it never sees them; unknown roles are reported", () => {
  const parsed = parseModelsFile("# defaults: 3\n# budget: medium (high)\nhardest tasks: x/y high\nbug-fix: inherit-parent\n");
  assert.deepEqual(parsed.roles["bug-fix"], ["inherit-parent"]);
  assert.deepEqual(parsed.unknownRoles, ["hardest tasks"]);
});

test("validateRoles flags a model that is not detected or above xhigh", () => {
  const models = parseListModels(SAMPLE);
  const ok = validateRoles({ "bug-fix": ["minimax-cn/MiniMax-M2.7 high", "auto"] }, models);
  assert.deepEqual(ok, []);
  const bad = validateRoles({ "bug-fix": ["nope/model-1 high", "minimax-cn/MiniMax-M2.7 max"] }, models);
  assert.equal(bad.length, 2);
  assert.ok(bad[0].includes("nope/model-1"));
  assert.ok(bad[1].includes("max"));
});

test("the user's default session model leads, and cross seats avoid families already taken", () => {
  const models = parseListModels(SAMPLE);
  const { roles, notes } = proposeDefaults(models, { budget: "large", primaryId: "minimax-cn/MiniMax-M2.7" });
  assert.ok(roles["feature, refactoring"][0].startsWith("minimax-cn/MiniMax-M2.7"));
  const runners = roles["arena runners"].map((v) => v.split(" ")[0]);
  assert.equal(new Set(runners).size, 3, `three distinct seats: ${runners}`);
  assert.notEqual(runners[0].split("/")[0], runners[2].split("/")[0], "cross seat is another vendor");
  assert.deepEqual(notes, []);
});
