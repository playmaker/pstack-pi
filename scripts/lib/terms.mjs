// Cursor (and other-harness) mechanism detector.
//
// The first entries mirror cursor/plugins `scripts/generate-pstack-harness-trees.mjs`
// so that our classification matches Cursor's own. The rest cover the names the
// upstream Harness section uses for Claude Code, Codex, OpenCode and Antigravity,
// which the Pi package must also translate. `key` doubles as the anchor id in
// `docs/harness/pi.md` (`<!-- term:`<key>` -->`).

export const TERMS = [
  { key: "`Task`", re: /`Task`|\bTask (tool|subagent|call)/ },
  { key: "AskQuestion", re: /AskQuestion/ },
  { key: "todolist", re: /\btodo ?list\b/i },
  { key: "generalPurpose", re: /generalPurpose/ },
  { key: "poteto-agent", re: /poteto-agent/ },
  { key: "comment-sicko", re: /comment-sicko/ },
  { key: "`readonly: true`", re: /readonly: (true|false)|readonly\/Ask/ },
  { key: "`environment: \"cloud\"`", re: /environment: "(cloud|local)"/ },
  { key: "cloud_base_branch", re: /cloud_base_branch/ },
  { key: "`run_in_background: true`", re: /run_in_background/ },
  { key: "`resume`", re: /`resume`/ },
  { key: "file_attachments", re: /file_attachments/ },
  { key: "claude-", re: /\bclaude-[a-z]+-\d/ },
  { key: "grok-", re: /\bgrok-\d/ },
  { key: "gpt-", re: /\bgpt-\d/ },
  { key: "gemini-", re: /\bgemini-\d/ },
  { key: "inherit-parent", re: /inherit-parent/ },
  { key: "pstack-models.mdc", re: /pstack-models\.mdc/ },
  { key: ".cursor/skills/", re: /\.cursor\/skills/ },
  { key: "~/.cursor/plugins/", re: /\.cursor\/plugins|\.cursor-plugin/ },
  { key: ".cursor/rules/", re: /\.cursor\/rules|always-applied rule/ },
  { key: "agent-transcripts", re: /agent-transcripts|\.cursor\/projects/ },
  { key: "Cursor-only features", re: /Bugbot|Cursor [Aa]utomations?|cursor\.(sh|com)\/automations|[Cc]loud agents?|built-in PR tool|cursor-team-kit|\bcreate-skill\b|deslop|control-cli|control-ui/ },
  { key: "`/loop`", re: /`\/loop`|Cursor's `\/loop`|\b\/loop command/ },
  { key: "custom mode", re: /\bcustom mode\b|option\+enter|alt\+enter/ },
  { key: "Cursor plan mode", re: /\bplan mode\b|\bPlan mode\b|\bCursor plan\b/ },
  { key: ".cursor/", re: /\.cursor\// },
  { key: "Cursor", re: /\bCursor\b/ },
  { key: "Claude Code", re: /Claude Code|\.claude\/|~\/\.claude/ },
  { key: "AskUserQuestion", re: /AskUserQuestion/ },
  { key: "Codex", re: /\bCodex\b|\.codex\/|openai\.yaml/ },
  { key: "OpenCode", re: /OpenCode/ },
  { key: "Antigravity", re: /Antigravity|antigravity/ },
];

// Keep the broad "Cursor" term last so narrow keys are still listed first.
const ORDERED = [...TERMS];

/** Terms found in `text`, in TERMS order. */
export function findTerms(text) {
  return ORDERED.filter((t) => t.re.test(text)).map((t) => t.key);
}

export const TERM_KEYS = ORDERED.map((t) => t.key);

// Names the term list does not know yet still look Cursor-specific. A sync
// reports them as `adapter` so a human decides whether they need a mapping.
const CURSORISH = /\bcursor(?:[-_][a-z0-9-]+|[A-Z][A-Za-z0-9]*)|\.cursor\b/gi;

/** Cursor-looking tokens in `text` that no TERM regex explains. */
export function unknownCursorNames(text) {
  const out = new Set();
  for (const m of String(text).matchAll(CURSORISH)) {
    const token = m[0];
    if (TERMS.some((t) => t.re.test(token))) continue;
    out.add(token);
  }
  return [...out];
}
