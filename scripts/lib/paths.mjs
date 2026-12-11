// Shared paths for the scripts, so build/scan/sync agree on where things live.
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
export const adapterPath = join(ROOT, "docs/harness/pi.md");
export const upstreamDir = join(ROOT, "upstream");
