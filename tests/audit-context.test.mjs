import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  auditContext,
  estimateTokens,
  extractCodeFences,
  extractRelativeLinks,
  formatMarkdown,
  parseArgs,
  parseFrontmatter,
} from "../skills/context-diet/scripts/audit-context.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("estimateTokens applies 4-char heuristic cleanly", () => {
  assert.equal(estimateTokens(""), 0);
  assert.equal(estimateTokens("abcd"), 1);
  assert.equal(estimateTokens("abcdefgh"), 2);
});

test("parseFrontmatter extracts folded descriptions and metadata", () => {
  const sample = [
    "---",
    "name: demo-skill",
    "description: >-",
    "  First line of description",
    "  and second line.",
    "---",
    "",
    "# Body",
  ].join("\n");

  const { frontmatter, body } = parseFrontmatter(sample);
  assert.equal(frontmatter.name, "demo-skill");
  assert.equal(frontmatter.description, "First line of description and second line.");
  assert.match(body, /# Body/);
});

test("extractCodeFences and extractRelativeLinks parse markdown accurately", () => {
  const md = [
    "See [guide](./references/guide.md) and [site](https://example.com).",
    "```js",
    "const a = 1;",
    "const b = 2;",
    "```",
  ].join("\n");

  assert.deepEqual(extractRelativeLinks(md), ["./references/guide.md"]);
  const fences = extractCodeFences(md);
  assert.equal(fences.length, 1);
  assert.equal(fences[0].lineCount, 2);
});

test("parseArgs validates flags and rejects invalid inputs", () => {
  const opts = parseArgs(["--turns", "100", "--budget", "1500", "--format", "json"]);
  assert.equal(opts.turns, 100);
  assert.equal(opts.budget, 1500);
  assert.equal(opts.format, "json");

  assert.throws(() => parseArgs(["--turns"]), /Missing value/);
  assert.throws(() => parseArgs(["--turns", "0"]), /Invalid --turns/);
  assert.throws(() => parseArgs(["--format", "yaml"]), /Invalid --format/);
});

test("auditContext detects bloat, duplicates, broken skill links, and missing ignore rules", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "context-diet-test-"));
  try {
    const repeatedParagraph =
      "Always execute the full database migration dry-run before touching production schema files and verify backward compatibility with zero-downtime deployment standards across every microservice.";

    const bigFence = ["```ts", ...Array.from({ length: 45 }, (_, i) => `const line${i} = ${i};`), "```"].join("\n");
    const padding = "Rule detail for architecture compliance. ".repeat(180);

    fs.writeFileSync(
      path.join(tmp, "CLAUDE.md"),
      [
        "# Project Rules",
        "",
        "Write clean, maintainable code and follow best practices at all times.",
        "Always handle errors gracefully.",
        "",
        repeatedParagraph,
        "",
        bigFence,
        "",
        padding,
      ].join("\n"),
    );

    fs.writeFileSync(
      path.join(tmp, "AGENTS.md"),
      ["# Agents", "", repeatedParagraph].join("\n"),
    );

    fs.mkdirSync(path.join(tmp, "skills", "broken-skill"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "skills", "broken-skill", "SKILL.md"),
      [
        "---",
        "name: broken-skill",
        "description: Demo skill with a broken relative reference.",
        "---",
        "",
        "Read [missing](./references/missing.md).",
      ].join("\n"),
    );

    fs.mkdirSync(path.join(tmp, "fixtures"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "fixtures", "huge.json"), "x".repeat(90 * 1024));

    const report = auditContext({ cwd: tmp, turns: 50 });
    const rules = report.findings.map((f) => f.rule);

    assert.ok(rules.includes("instruction-bloat"));
    assert.ok(rules.includes("inline-code-bloat"));
    assert.ok(rules.includes("duplicate-instructions"));
    assert.ok(rules.includes("generic-filler"));
    assert.ok(rules.includes("broken-skill-link"));
    assert.ok(rules.includes("missing-ai-ignore"));
    assert.equal(report.grade, "BLOATED");

    const md = formatMarkdown(report);
    assert.match(md, /Context Diet Report/);
    assert.match(md, /fixtures\/huge\.json/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("token-diet repository itself passes context-diet as LEAN", () => {
  const report = auditContext({ cwd: REPO_ROOT });
  assert.equal(report.summary.skillFileCount, 2);
  assert.equal(report.counts.high, 0);
  assert.equal(report.grade, "LEAN");
});
