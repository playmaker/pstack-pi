// Parse the YAML-ish frontmatter used by Agent Skills and pi-subagents agent files.
//
// Only the subset these formats need is supported: `key: value` lines, with an
// optional quoted value. Multi-line values are not supported; callers that need
// them (long descriptions) should keep the value on one line, which is what the
// upstream pstack files do.

export function splitFrontmatter(text) {
  if (!text.startsWith("---\n") && !text.startsWith("---\r\n")) {
    return { frontmatter: null, body: text };
  }
  const lines = text.split("\n");
  const end = lines.indexOf("---", 1);
  if (end === -1) return { frontmatter: null, body: text };
  return {
    frontmatter: lines.slice(1, end).join("\n"),
    body: lines.slice(end + 1).join("\n").replace(/^\n+/, ""),
  };
}

export function unquote(value) {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/** Parse `key: value` lines into an object. Later keys win. */
export function parseFrontmatter(text) {
  const { frontmatter } = splitFrontmatter(text);
  const result = {};
  if (frontmatter === null) return result;
  for (const rawLine of frontmatter.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1);
    result[key] = unquote(value);
  }
  return result;
}

/** Parse a comma-separated list field such as `tools: read, grep, bash`. */
export function parseList(value) {
  if (value === undefined || value === null) return [];
  return String(value)
    .split(",")
    .map((item) => unquote(item))
    .filter((item) => item.length > 0);
}

/** Serialize a frontmatter object back to a `---` block followed by the body. */
export function renderFrontmatter(fields, body) {
  const lines = [];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      lines.push(`${key}: ${value.join(", ")}`);
      continue;
    }
    const text = String(value);
    const needsQuotes = /[:#]\s|^\s|\s$|^["']/.test(text);
    lines.push(`${key}: ${needsQuotes ? JSON.stringify(text) : text}`);
  }
  return `---\n${lines.join("\n")}\n---\n\n${body.replace(/^\n+/, "")}`;
}
