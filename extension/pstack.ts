// pstack-pi extension: command aliases, sticky poteto-mode, and pstack_status.
//
// Deliberately thin. Todo lists, transcripts and memory come from the Pi
// extensions the user already runs; this file only adds what pstack needs that
// Pi has no built-in for.
//
//   /poteto-mode <task>   = /skill:poteto-mode <task>
//   /setup-pstack         = /skill:setup-pstack
//   /poteto-help <q>      = /skill:poteto-help <q>
//   /pstack-sync          = /skill:pstack-sync
//   /pstack-mode on|off|status   sticky poteto-mode across turns (session-scoped)
//   tool pstack_status    read-only: setup, paths, sticky, upstream version

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ENTRY_TYPE = "pstack-mode" as const;
const SKILL = "poteto-mode";

type ModeEntry = { on: boolean };

function agentDir(): string {
  return process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
}

function upstreamVersion(): { version: string | null; commit: string | null } {
  try {
    const m = JSON.parse(readFileSync(join(ROOT, "upstream", "UPSTREAM.json"), "utf8"));
    return { version: m.version ?? null, commit: m.commit ?? null };
  } catch {
    return { version: null, commit: null };
  }
}

function skillPath(name: string): string {
  return join(ROOT, "skills", name, "SKILL.md");
}

export default function (pi: ExtensionAPI) {
  // ---- sticky state, rebuilt from the active session branch ------------------
  let sticky: boolean | null = null; // null = not yet reconstructed

  const reconstruct = (ctx: ExtensionContext) => {
    sticky = false;
    for (const entry of ctx.sessionManager.getBranch()) {
      if (entry.type === "custom" && entry.customType === ENTRY_TYPE) {
        const data = entry.data as Partial<ModeEntry> | undefined;
        sticky = Boolean(data?.on);
      }
    }
  };
  pi.on("session_start", async (_e, ctx) => reconstruct(ctx));
  pi.on("session_tree", async (_e, ctx) => reconstruct(ctx));

  const isOn = (ctx: ExtensionContext) => {
    if (sticky === null) reconstruct(ctx);
    return sticky === true;
  };

  // ---- skill command aliases -------------------------------------------------
  // A command consumes the prompt, so the alias re-sends it as `/skill:<name>`,
  // which Pi expands exactly as if the user typed it. In print mode Pi would
  // exit before that queued turn starts, so wait for `agent_start` then idle.
  let lastAgentStart = 0;
  pi.on("agent_start", async () => {
    lastAgentStart = Date.now();
  });
  const alias = (name: string, description: string) => ({
    description,
    handler: async (args: string, ctx: ExtensionCommandContext) => {
      const task = (args ?? "").trim();
      const sentAt = Date.now();
      pi.sendUserMessage(task ? `/skill:${name} ${task}` : `/skill:${name}`, { expandPromptTemplates: true });
      if (ctx.hasUI) return;
      while (lastAgentStart < sentAt && Date.now() - sentAt < 2000) await new Promise((r) => setTimeout(r, 20));
      await ctx.waitForIdle();
    },
  });
  pi.registerCommand(SKILL, alias(SKILL, "Run a task in poteto-mode (pstack). Attaches the skill to this message only; /pstack-mode on keeps it on."));
  pi.registerCommand("setup-pstack", alias("setup-pstack", "Configure pstack's per-role models and reasoning budget for Pi."));
  pi.registerCommand("poteto-help", alias("poteto-help", "Which pstack skill fits, and how to prompt it."));
  pi.registerCommand("pstack-sync", alias("pstack-sync", "Check cursor/plugins/pstack for changes and update this Pi package."));

  // ---- /pstack-mode on|off|status -------------------------------------------
  pi.registerCommand("pstack-mode", {
    description: "Keep poteto-mode on across turns: /pstack-mode on|off|status",
    getArgumentCompletions: (prefix: string) =>
      ["on", "off", "status"]
        .filter((v) => v.startsWith(prefix))
        .map((v) => ({ value: v, label: v })),
    handler: async (args: string, ctx: ExtensionCommandContext) => {
      const arg = (args ?? "").trim().toLowerCase();
      if (arg === "status" || arg === "") {
        ctx.ui.notify(`poteto-mode is ${isOn(ctx) ? "on" : "off"}`, "info");
        return;
      }
      if (arg !== "on" && arg !== "off") {
        ctx.ui.notify(`usage: /pstack-mode on|off|status (got "${args}")`, "warning");
        return;
      }
      pi.appendEntry(ENTRY_TYPE, { on: arg === "on" } satisfies ModeEntry);
      sticky = arg === "on";
      ctx.ui.notify(arg === "on" ? "poteto-mode is on for the rest of this session. /pstack-mode off to clear." : "poteto-mode is off.", "info");
    },
  });

  // ---- sticky prefix ---------------------------------------------------------
  pi.on("input", async (event, ctx) => {
    if (!isOn(ctx)) return { action: "continue" };
    if (event.source === "extension") return { action: "continue" };
    const text = event.text.trim();
    if (!text || text.startsWith("/")) return { action: "continue" };
    // The input event runs before skill expansion, so prefixing the skill
    // command makes Pi load SKILL.md and treat the user's text as the request.
    return { action: "transform", text: `/skill:${SKILL}\n\n${event.text}` };
  });

  // ---- pstack_status ---------------------------------------------------------
  pi.registerTool({
    name: "pstack_status",
    label: "pstack status",
    description:
      "Read-only pstack setup for Pi: whether /setup-pstack has written the models file, the models file and adapter paths, whether sticky poteto-mode is on, and the vendored upstream pstack version. Call once at task start.",
    promptSnippet: "Call pstack_status once at the start of a pstack task to learn the models file and adapter paths.",
    parameters: Type.Object({}),
    async execute(_id, _params, _signal, _onUpdate, ctx) {
      const modelsPath = join(agentDir(), "pstack", "models.md");
      const adapterPath = join(ROOT, "docs", "harness", "pi.md");
      const result = {
        setup: existsSync(modelsPath),
        modelsPath,
        adapterPath,
        packageRoot: ROOT,
        skillsDir: join(ROOT, "skills"),
        potetoModeSkill: skillPath(SKILL),
        sticky: isOn(ctx),
        upstream: upstreamVersion(),
      };
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], details: undefined };
    },
  });
}
