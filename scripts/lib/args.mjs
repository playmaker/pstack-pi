// Minimal, dependency-free argv parser: `--flag`, `--key value`, `--key=value`,
// repeatable keys collect into arrays. Node's util.parseArgs has changed
// behavior across releases for bare boolean flags, so scripts use this instead.

export function parseArgv(argv, { flags = [], strings = [], multiple = [] } = {}) {
  const out = {};
  for (const f of flags) out[f] = false;
  for (const s of strings) out[s] = multiple.includes(s) ? [] : undefined;
  for (const m of multiple) if (!(m in out)) out[m] = [];
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (!tok.startsWith("--")) continue;
    let key = tok.slice(2);
    let value;
    const eq = key.indexOf("=");
    if (eq !== -1) {
      value = key.slice(eq + 1);
      key = key.slice(0, eq);
    }
    if (flags.includes(key)) {
      out[key] = value === undefined ? true : value !== "false";
    } else if (strings.includes(key) || multiple.includes(key)) {
      if (value === undefined) value = argv[++i];
      if (multiple.includes(key)) out[key].push(value);
      else out[key] = value;
    } else {
      throw new Error(`unknown option --${key}`);
    }
  }
  return out;
}
