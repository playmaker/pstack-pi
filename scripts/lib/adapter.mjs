// Adapter coverage: every Cursor name the scanner can find must have a
// mapping block in docs/harness/pi.md.

const ANCHOR = /<!-- term:`?([^`>]+)`? -->/g;

/** Return `{ [termKey]: blockText }` from adapter markdown. Backticks are ignored on both sides, so `<!-- term:Task -->` and `<!-- term:`Task` -->` both match the key `` `Task` ``. */
export function parseAdapter(text) {
  const map = {};
  const matches = [...text.matchAll(ANCHOR)];
  matches.forEach((m, i) => {
    const start = m.index + m[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const key = m[1].replace(/`/g, "").trim();
    map[key] = text.slice(start, end).trim();
  });
  return map;
}

const bare = (k) => k.replace(/`/g, "").trim();

/** Throw, naming the missing keys, unless `keys` ⊆ adapter anchors. */
export function assertCoverage(keys, adapterText, { adapterPath = "docs/harness/pi.md" } = {}) {
  const present = new Set(Object.keys(parseAdapter(adapterText)).map(bare));
  const missing = keys.filter((k) => !present.has(bare(k)));
  if (missing.length > 0) {
    throw new Error(
      `Adapter ${adapterPath} has no mapping for ${missing.length} scanner term(s): ${missing
        .map((k) => `\`${k}\``)
        .join(", ")}. Add a \`<!-- term:\`<key>\` -->\` block for each before building.`,
    );
  }
}
