// Pi model catalog and pstack role table.
//
// Pi identifies a model as `<provider>/<model>` and sets reasoning with a
// separate `thinking` level, so the Cursor slug scheme (`claude-opus-5-5-xhigh-fast`)
// is replaced by `<provider>/<model> <level>`. The role labels, the three budgets
// and the `xhigh > high > medium > low` ladder are upstream pstack's.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const LADDER = ["xhigh", "high", "medium", "low"];
export const BUDGETS = { large: 0, medium: 1, small: 2 };
export const BUDGET_LABELS = {
  large: "large — xhigh reasoning",
  medium: "medium — high reasoning",
  small: "small — medium reasoning",
};

// Role → seat targets at the `large` budget. A panel is a list of seats; each
// seat is `[slot, level]` where slot is `primary` (strongest model family),
// `secondary` (next family, any vendor) or `cross` (a different vendor when one exists).
export const ROLE_SEATS = {
  "feature, refactoring": [["primary", "xhigh"]],
  "bug-fix": [["primary", "xhigh"]],
  "perf-issue": [["primary", "xhigh"]],
  hillclimb: [["primary", "xhigh"]],
  "judgment and prose": [["primary", "xhigh"]],
  "swarm workers": [["primary", "high"]],
  "arena runners": [["primary", "high"], ["secondary", "high"], ["cross", "xhigh"]],
  "arena cross-judge pool": [["secondary", "high"], ["cross", "xhigh"]],
  "interrogate reviewers": [["primary", "high"], ["secondary", "high"], ["cross", "xhigh"]],
};

/** Parse `pi --list-models` output. Columns: provider model context max-out thinking images. */
export function parseListModels(text) {
  const out = [];
  for (const raw of String(text).split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("provider")) continue;
    const m = line.match(/^(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(yes|no)\s+(yes|no)\s*$/i);
    if (!m) continue;
    out.push({
      provider: m[1],
      model: m[2],
      id: `${m[1]}/${m[2]}`,
      context: m[3],
      maxOut: m[4],
      thinking: m[5].toLowerCase() === "yes",
      images: m[6].toLowerCase() === "yes",
    });
  }
  return out;
}

/** Run `pi --list-models` and parse it. Returns `[]` when pi is unavailable. */
export function detectModels() {
  try {
    return parseListModels(execFileSync("pi", ["--list-models"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  } catch {
    return [];
  }
}

export function budgetSteps(label) {
  const steps = BUDGETS[label];
  if (steps === undefined) throw new Error(`unknown budget "${label}"`);
  return steps;
}

export function moveLevel(level, steps) {
  const i = LADDER.indexOf(level);
  if (i === -1) throw new Error(`unknown level "${level}"`);
  return LADDER[Math.max(0, Math.min(LADDER.length - 1, i + steps))];
}

const toBytes = (s) => {
  const m = String(s).match(/^([\d.]+)\s*([KMG]?)B?$/i);
  if (!m) return 0;
  const mult = { "": 1, K: 1e3, M: 1e6, G: 1e9 }[m[2].toUpperCase()] ?? 1;
  return parseFloat(m[1]) * mult;
};

/** Family = vendor + base model name, with speed/preview suffixes and trailing versions removed. */
export function familyOf(provider, model) {
  const base = model
    .replace(/-(highspeed|fast|preview|exp|latest|thinking)$/i, "")
    .replace(/-v?\d+(\.\d+)*$/i, "");
  return `${provider}/${base}`;
}

/**
 * Rank models: the user's default session model first, then thinking-capable,
 * then larger context, then larger output. `primaryId` is the model the user
 * actually runs Pi on (settings.json `defaultProvider/defaultModel`).
 */
export function rankModels(models, primaryId = null) {
  return [...models].sort(
    (a, b) =>
      Number(b.id === primaryId) - Number(a.id === primaryId) ||
      Number(b.thinking) - Number(a.thinking) ||
      toBytes(b.context) - toBytes(a.context) ||
      toBytes(b.maxOut) - toBytes(a.maxOut) ||
      a.id.localeCompare(b.id),
  );
}

/** Read `defaultProvider/defaultModel` from the Pi settings file. Returns an id or null. */
export function detectDefaultModel(agentDir = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent")) {
  try {
    const s = JSON.parse(readFileSync(join(agentDir, "settings.json"), "utf8"));
    if (s.defaultProvider && s.defaultModel) return `${s.defaultProvider}/${s.defaultModel}`;
  } catch {}
  return null;
}

/** Ordered distinct families with their best model. */
export function familyLeaders(models, primaryId = null) {
  const leaders = [];
  const seen = new Set();
  for (const m of rankModels(models, primaryId)) {
    const fam = familyOf(m.provider, m.model);
    if (seen.has(fam)) continue;
    seen.add(fam);
    leaders.push({ family: fam, vendor: m.provider, model: m });
  }
  return leaders;
}

function pickModel(leaders, slot, primaryVendor, taken = []) {
  if (leaders.length === 0) return null;
  const fresh = (l) => !taken.includes(l.family);
  if (slot === "primary") return leaders[0];
  if (slot === "secondary") return leaders.find((l) => l.family !== leaders[0].family) ?? leaders[0];
  if (slot === "cross") {
    return (
      leaders.find((l) => l.vendor !== primaryVendor && fresh(l)) ??
      leaders.find((l) => l.vendor !== primaryVendor) ??
      leaders.find(fresh) ??
      leaders[1] ??
      leaders[0]
    );
  }
  throw new Error(`unknown slot ${slot}`);
}

/**
 * Build the role table for `models` at `budget`.
 * `notes` explains every seat that could not get its preferred vendor or family.
 */
export function proposeDefaults(models, { budget = "large", primaryId = null } = {}) {
  const steps = budgetSteps(budget);
  const leaders = familyLeaders(models, primaryId);
  const primaryVendor = leaders[0]?.vendor ?? null;
  const roles = {};
  const notes = [];
  for (const [role, seats] of Object.entries(ROLE_SEATS)) {
    roles[role] = [];
    const taken = [];
    for (const [slot, level] of seats) {
      const picked = pickModel(leaders, slot, primaryVendor, taken);
      taken.push(picked?.family);
      if (!picked) {
        roles[role].push("inherit-parent");
        notes.push(`${role}: no model detected, seat ${slot} runs on the parent model.`);
        continue;
      }
      if (slot === "cross" && picked.vendor === primaryVendor) {
        notes.push(`${role}: every detected model shares vendor "${primaryVendor}", so the cross-vendor seat uses ${picked.family}.`);
      }
      roles[role].push(`${picked.model.id} ${moveLevel(level, steps)}`);
    }
  }
  return { roles, notes };
}

// ---- models.md ---------------------------------------------------------------

export const MODELS_FILE_HEADER = [
  "# pstack model configuration (Pi). One line per role. Delete a line to fall back to the skill default.",
  "# A value is `<provider>/<model> <level>` or `inherit-parent` / `auto` (role runs on the parent chat model: omit Agent `model` and `thinking`, spawn `general-purpose`). Alias entries in a panel list still count toward its fan-out.",
];

export function renderModelsFile(roles, budget) {
  const level = moveLevel("xhigh", budgetSteps(budget));
  const lines = [
    ...MODELS_FILE_HEADER,
    "# defaults: 3",
    `# budget: ${budget} (${level})`,
    ...Object.entries(roles).map(([role, values]) => `${role}: ${values.join(", ")}`),
  ];
  return lines.join("\n") + "\n";
}

/** Parse models.md. Unknown roles (not in ROLE_SEATS) are returned separately so the caller can drop them. */
export function parseModelsFile(text) {
  const roles = {};
  const unknownRoles = [];
  let budget = null;
  let defaults = null;
  for (const raw of String(text).split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      const b = line.match(/^#\s*budget:\s*([a-z]+)/i);
      if (b) budget = b[1].toLowerCase();
      const d = line.match(/^#\s*defaults:\s*(\d+)/);
      if (d) defaults = d[1];
      continue;
    }
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const role = line.slice(0, idx).trim();
    const values = line
      .slice(idx + 1)
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    if (ROLE_SEATS[role]) roles[role] = values;
    else unknownRoles.push(role);
  }
  return { budget, defaults, roles, unknownRoles };
}

/** Return problems for values whose model is not in `models` or whose level is above xhigh. */
export function validateRoles(roles, models) {
  const known = new Set(models.map((m) => m.id));
  const problems = [];
  for (const [role, values] of Object.entries(roles)) {
    for (const value of values) {
      if (value === "inherit-parent" || value === "auto") continue;
      const last = value.split(" ").at(-1);
      const id = LADDER.includes(last) || last === "max" ? value.slice(0, value.lastIndexOf(" ")) : value;
      if (!known.has(id)) problems.push(`${role}: "${id}" is not a detected model.`);
      else if (last === "max") problems.push(`${role}: "${value}" is above xhigh.`);
      else if (!LADDER.includes(last)) problems.push(`${role}: "${value}" has no level on the ladder ${LADDER.join(" > ")}.`);
    }
  }
  return problems;
}
