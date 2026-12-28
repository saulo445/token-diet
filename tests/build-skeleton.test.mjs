import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildSkeleton,
  extractSymbols,
  formatMarkdown,
  isTestFile,
  parseArgs,
} from "../skills/repo-skeleton/scripts/build-skeleton.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("isTestFile identifies test files across ecosystems", () => {
  assert.equal(isTestFile("src/utils.test.ts"), true);
  assert.equal(isTestFile("tests/api.spec.js"), true);
  assert.equal(isTestFile("pkg/test_auth.py"), true);
  assert.equal(isTestFile("internal/store_test.go"), true);
  assert.equal(isTestFile("src/utils.ts"), false);
});

test("extractSymbols parses JS/TS, Python, Go, and Rust signatures with line numbers", () => {
  const tsCode = [
    "export interface User { id: string }",
    "export class AuthService {}",
    "export async function fetchUser(id: string) {",
    "  return id;",
    "}",
    "export const formatName = (name: string) => name.trim();",
    'app.get("trust proxy fn");',
    'app.get("/api/health", handler);',
  ].join("\n");

  const tsSyms = extractSymbols("src/auth.ts", tsCode);
  assert.deepEqual(
    tsSyms.map((s) => `${s.line}:${s.signature}`),
    [
      "1:export interface User",
      "2:export class AuthService",
      "3:export fn fetchUser(id: string)",
      "6:export const formatName(name: string) =>",
      "8:GET /api/health",
    ],
  );

  const pyCode = [
    '@router.post("/items")',
    "async def create_item(payload):",
    "    return payload",
    "class Inventory:",
    "    pass",
  ].join("\n");
  const pySyms = extractSymbols("app/items.py", pyCode);
  assert.equal(pySyms.length, 3);
  assert.equal(pySyms[0].signature, "POST /items");

  const goCode = "type Config struct{}\nfunc NewServer(addr string) error { return nil }\n";
  const goSyms = extractSymbols("server.go", goCode);
  assert.equal(goSyms.length, 2);
  assert.equal(goSyms[1].signature, "func NewServer(addr string)");

  const rsCode = "pub struct Engine;\npub async fn start() {}\n";
  const rsSyms = extractSymbols("lib.rs", rsCode);
  assert.equal(rsSyms.length, 2);
  assert.equal(rsSyms[1].signature, "pub fn start");
});

test("parseArgs validates CLI options", () => {
  const opts = parseArgs(["--dir", "src", "--include-tests", "--max-files", "50"]);
  assert.equal(opts.dir, "src");
  assert.equal(opts.includeTests, true);
  assert.equal(opts.maxFiles, 50);

  assert.throws(() => parseArgs(["--dir"]), /Missing value/);
  assert.throws(() => parseArgs(["--max-files", "-5"]), /Invalid --max-files/);
});

test("buildSkeleton skips tests by default and computes token savings", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "repo-skeleton-test-"));
  try {
    fs.writeFileSync(
      path.join(tmp, "package.json"),
      JSON.stringify({ name: "sample-app", scripts: { test: "node --test", build: "tsc" } }),
    );
    fs.mkdirSync(path.join(tmp, "src"));
    fs.writeFileSync(
      path.join(tmp, "src", "service.ts"),
      [
        "export function calculateTotal(items: number[]) {",
        "  // Detailed implementation body that takes many tokens when read in full",
        "  const subtotal = items.reduce((acc, n) => acc + n, 0);",
        "  const tax = subtotal * 0.1;",
        "  const discount = subtotal > 100 ? 15 : 0;",
        "  return Math.max(0, subtotal + tax - discount);",
        "}",
      ].join("\n"),
    );
    fs.writeFileSync(
      path.join(tmp, "src", "service.test.ts"),
      "export function testHelper() { return true; }\n",
    );

    const report = buildSkeleton({ cwd: tmp });
    assert.equal(report.stats.includedFiles, 1);
    assert.equal(report.stats.skippedTestFiles, 1);
    assert.ok(report.stats.rawTokens > 0);
    assert.ok(report.packageSummary.scripts.includes("test"));

    const md = formatMarkdown(report);
    assert.match(md, /src\/service\.ts/);
    assert.match(md, /L1` export fn calculateTotal/);
    assert.doesNotMatch(md, /service\.test\.ts/);

    const withTests = buildSkeleton({ cwd: tmp, includeTests: true });
    assert.equal(withTests.stats.includedFiles, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("buildSkeleton achieves high compression on token-diet itself", () => {
  const report = buildSkeleton({ cwd: REPO_ROOT });
  assert.ok(report.stats.includedFiles >= 2);
  assert.ok(report.stats.savedPercent >= 70, `Expected >=70% savings, got ${report.stats.savedPercent}%`);
});
