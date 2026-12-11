// Pi's /setup-pstack backend. The skill orchestrates (ask, confirm); this
// script detects, proposes, validates and writes so each step is deterministic.
//
//   node scripts/setup-pstack.mjs --path
//   node scripts/setup-pstack.mjs --propose [--budget large|medium|small|keep] [--models file]
//   node scripts/setup-pstack.mjs --write  [--budget B|keep] [--current file] [--role "role: a/x high, auto"]... [--models file] [--force]
//
// `--models file` is a saved `pi --list-models` output, for tests and offline use.
// `--role` overrides one role after `--current` was applied; repeatable.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgv } from "./lib/args.mjs";
import {
  BUDGET_LABELS,
  BUDGETS,
  LADDER,
  moveLevel,
  detectDefaultModel,
  detectModels,
  parseListModels,
  parseModelsFile,
  proposeDefaults,
  renderModelsFile,
  ROLE_SEATS,
  validateRoles,
} from "./lib/models.mjs";

export function agentDir(dir = process.env.PI_CODING_AGENT_DIR) {
  return dir || join(homedir(), ".pi", "agent");
}

export function modelsPath(dir = agentDir()) {
  return join(dir, "pstack", "models.md");
}

/**
 * Apply the user's choices on top of the proposal.
 * - Lines kept from the current file keep their ids and move by the budget delta
 *   (large→medium lowers one step), so a panel's seat levels stay distinct.
 * - `--role` overrides are explicit and written as given.
 * - Aliases are never touched.
 */
export function resolveRoles(proposed, { current = null, roleOverrides = [], budget = "large", previousBudget = null }) {
  const roles = { ...proposed };
  const delta = BUDGETS[budget] - BUDGETS[previousBudget ?? budget];
  if (current) {
    for (const [role, values] of Object.entries(current.roles)) {
      if (!roles[role]) continue;
      roles[role] = values.map((v) => moveBy(v, delta));
    }
  }
  for (const spec of roleOverrides) {
    const idx = spec.indexOf(":");
    if (idx === -1) throw new Error(`--role expects "role: values", got ${spec}`);
    const role = spec.slice(0, idx).trim();
    if (!ROLE_SEATS[role]) throw new Error(`unknown role "${role}". Known: ${Object.keys(ROLE_SEATS).join(", ")}`);
    roles[role] = spec
      .slice(idx + 1)
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return roles;
}

function moveBy(value, delta) {
  const level = value.split(" ").at(-1);
  if (!LADDER.includes(level)) return value;
  return `${value.slice(0, value.lastIndexOf(" "))} ${moveLevel(level, delta)}`;
}

export function main(argv = process.argv.slice(2), { io = { out: console.log, err: console.error } } = {}) {
  const values = parseArgv(argv, {
    flags: ["propose", "write", "path", "force"],
    strings: ["budget", "models", "agent-dir", "current"],
    multiple: ["role"],
  });
  if (values.budget === undefined) values.budget = "large";
  const dir = agentDir(values["agent-dir"]);
  const target = modelsPath(dir);
  if (values.path) {
    io.out(target);
    return target;
  }
  const validBudget = (b) => b === "keep" || Object.hasOwn(BUDGET_LABELS, b);
  if (!validBudget(values.budget)) throw new Error(`--budget must be one of ${Object.keys(BUDGET_LABELS).join(", ")}`);

  const models = values.models ? parseListModels(readFileSync(values.models, "utf8")) : detectModels();
  const existingText = existsSync(target) ? readFileSync(target, "utf8") : null;
  const existing = existingText ? parseModelsFile(existingText) : null;
  const current = values.current ? parseModelsFile(readFileSync(values.current, "utf8")) : existing;
  const budget = values.budget === "keep" ? current?.budget ?? "large" : values.budget;

  if (values.propose) {
    const { roles, notes } = proposeDefaults(models, { budget, primaryId: detectDefaultModel(dir) });
    const result = {
      modelsPath: target,
      budget,
      budgetLabel: BUDGET_LABELS[budget],
      detected: models.map((m) => m.id),
      current: existing ? { budget: existing.budget, roles: existing.roles, dropped: existing.unknownRoles } : null,
      proposed: roles,
      notes,
      problems: validateRoles(roles, models),
    };
    io.out(JSON.stringify(result, null, 2));
    return result;
  }

  if (values.write) {
    if (models.length === 0 && !values.force) throw new Error("no models detected; pass --models <file> or --force");
    const { roles: proposed } = proposeDefaults(models, { budget, primaryId: detectDefaultModel(dir) });
    const roles = resolveRoles(proposed, {
      current,
      roleOverrides: values.role ?? [],
      budget,
      previousBudget: current && current.budget !== budget ? current.budget : budget,
    });
    const problems = validateRoles(roles, models);
    if (problems.length > 0 && !values.force) throw new Error(`validation failed:\n  ${problems.join("\n  ")}`);
    mkdirSync(dirname(target), { recursive: true });
    const text = renderModelsFile(roles, budget);
    writeFileSync(target, text);
    const result = { written: target, budget, roles, dropped: current?.unknownRoles ?? [], text };
    io.out(JSON.stringify(result, null, 2));
    return result;
  }

  throw new Error("pass --propose, --write, or --path");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
