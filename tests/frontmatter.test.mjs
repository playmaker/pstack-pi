import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFrontmatter, parseList, renderFrontmatter, splitFrontmatter } from "../scripts/lib/frontmatter.mjs";

test("no frontmatter returns empty object and whole text as body", () => {
  const text = "# Title\n\nbody";
  assert.deepEqual(parseFrontmatter(text), {});
  assert.deepEqual(splitFrontmatter(text), { frontmatter: null, body: text });
});

test("quoted values lose their quotes", () => {
  const fm = parseFrontmatter('---\nname: "poteto agent"\ndescription: \'single quoted\'\n---\nbody');
  assert.equal(fm.name, "poteto agent");
  assert.equal(fm.description, "single quoted");
});

test("multi-line file with colon inside a quoted description", () => {
  const fm = parseFrontmatter(
    '---\nname: x\ndescription: "Use for: a, b, and c"\ntools: read, grep, find\n---\n\n# Body\nline',
  );
  assert.equal(fm.description, "Use for: a, b, and c");
  assert.deepEqual(parseList(fm.tools), ["read", "grep", "find"]);
});

test("splitFrontmatter strips leading blank lines from the body", () => {
  const { frontmatter, body } = splitFrontmatter("---\nname: x\n---\n\n\nbody\n");
  assert.equal(frontmatter, "name: x");
  assert.equal(body, "body\n");
});

test("unterminated frontmatter is treated as no frontmatter", () => {
  assert.deepEqual(splitFrontmatter("---\nname: x\nbody"), { frontmatter: null, body: "---\nname: x\nbody" });
});

test("renderFrontmatter quotes values that contain a colon-space and round-trips", () => {
  const text = renderFrontmatter({ name: "poteto-agent", description: "Delegate: code tasks", tools: ["read", "bash"] }, "Body");
  assert.equal(text, '---\nname: poteto-agent\ndescription: "Delegate: code tasks"\ntools: read, bash\n---\n\nBody');
  const fm = parseFrontmatter(text);
  assert.equal(fm.description, "Delegate: code tasks");
  assert.deepEqual(parseList(fm.tools), ["read", "bash"]);
});
