#!/usr/bin/env node

/**
 * repo-skeleton: Compact codebase symbol & entrypoint extractor.
 * Zero external dependencies — requires Node.js 18+.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  ".pnpm-store",
  "dist",
  "build",
  ".next",
  ".nuxt",
  ".svelte-kit",
  "out",
  "coverage",
  "__pycache__",
  ".venv",
  "venv",
  "target",
  "vendor",
  ".turbo",
  ".cache",
  ".idea",
  ".vscode",
]);

const CODE_EXTENSIONS = new Set([
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
  ".py",
  ".go",
  ".rs",
]);

const MAX_FILE_BYTES = 512 * 1024;

function requireValue(argv, index, flag) {
  const value = argv[index];
  if (value === undefined || (value.startsWith("-") && !/^-\d/.test(value))) {
    throw new Error(`Missing value for ${flag}`);
  }
  return value;
}

export function parseArgs(argv) {
  const options = {
    cwd: process.cwd(),
    dir: null,
    maxFiles: 200,
    maxSymbols: 25,
    includeTests: false,
    includeDocs: false,
    format: "md",
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case "--cwd":
        options.cwd = path.resolve(requireValue(argv, ++i, "--cwd"));
        break;
      case "--dir":
        options.dir = requireValue(argv, ++i, "--dir");
        break;
      case "--max-files": {
        const raw = requireValue(argv, ++i, "--max-files");
        const parsed = Number.parseInt(raw, 10);
        if (Number.isNaN(parsed) || parsed <= 0) {
          throw new Error(`Invalid --max-files "${raw}". Must be a positive integer.`);
        }
        options.maxFiles = parsed;
        break;
      }
      case "--max-symbols": {
        const raw = requireValue(argv, ++i, "--max-symbols");
        const parsed = Number.parseInt(raw, 10);
        if (Number.isNaN(parsed) || parsed <= 0) {
          throw new Error(`Invalid --max-symbols "${raw}". Must be a positive integer.`);
        }
        options.maxSymbols = parsed;
        break;
      }
      case "--include-tests":
        options.includeTests = true;
        break;
      case "--include-docs":
        options.includeDocs = true;
        break;
      case "--format":
        options.format = requireValue(argv, ++i, "--format").toLowerCase();
        break;
      case "-h":
      case "--help":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!["md", "json"].includes(options.format)) {
    throw new Error(`Invalid --format "${options.format}". Use "md" or "json".`);
  }

  return options;
}

export function estimateTokens(text) {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function isTestFile(relPath) {
  const norm = relPath.replace(/\\/g, "/");
  return (
    /(?:^|\/)(?:__tests__|tests?|specs?)\//i.test(norm) ||
    /\.(?:test|spec)\.[^./]+$/i.test(norm) ||
    /(?:^|\/)test_[^/]+\.py$/i.test(norm) ||
    /_test\.go$/i.test(norm)
  );
}

function loadSimpleIgnorePatterns(rootDir) {
  const ignoredNames = new Set();
  for (const file of [".gitignore", ".aiignore", ".cursorignore"]) {
    const full = path.join(rootDir, file);
    if (!fs.existsSync(full)) continue;
    let text;
    try {
      text = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#") || line.startsWith("!")) continue;
      // Handle simple directory or filename patterns safely
      const cleaned = line.replace(/^\/+|\/+$/g, "");
      if (cleaned && !cleaned.includes("*") && !cleaned.includes("/")) {
        ignoredNames.add(cleaned);
      }
    }
  }
  return ignoredNames;
}

function compactParams(rawParams) {
  const cleaned = rawParams.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 42) return cleaned;
  return `${cleaned.slice(0, 39)}...`;
}

export function extractSymbols(filePath, content, maxSymbols = 25) {
  const ext = path.extname(filePath).toLowerCase();
  const lines = content.split(/\r?\n/);
  const symbols = [];
  const fallbackSymbols = [];

  const push = (list, line, kind, signature) => {
    if (list.length < maxSymbols) {
      list.push({ line, kind, signature });
    }
  };

  if ([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".mts", ".cts"].includes(ext)) {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lineNo = i + 1;

      let m;
      if ((m = /^export\s+(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(([^)]*)\)/.exec(line))) {
        push(symbols, lineNo, "fn", `export fn ${m[1]}(${compactParams(m[2])})`);
      } else if ((m = /^export\s+(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z0-9_$]+)/.exec(line))) {
        push(symbols, lineNo, "class", `export class ${m[1]}`);
      } else if ((m = /^export\s+(interface|type|enum)\s+([A-Za-z0-9_$]+)/.exec(line))) {
        push(symbols, lineNo, m[1], `export ${m[1]} ${m[2]}`);
      } else if ((m = /^export\s+const\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/.exec(line))) {
        push(symbols, lineNo, "fn", `export const ${m[1]}(${compactParams(m[2])}) =>`);
      } else if ((m = /^export\s+const\s+([A-Za-z0-9_$]+)/.exec(line))) {
        push(symbols, lineNo, "const", `export const ${m[1]}`);
      } else if ((m = /\b(?:app|router)\.(get|post|put|patch|delete)\(\s*["'`](\/[^"'`]*)["'`]/i.exec(line))) {
        push(symbols, lineNo, "route", `${m[1].toUpperCase()} ${m[2]}`);
      } else if ((m = /^(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(([^)]*)\)/.exec(line))) {
        push(fallbackSymbols, lineNo, "fn", `fn ${m[1]}(${compactParams(m[2])})`);
      } else if ((m = /^class\s+([A-Za-z0-9_$]+)/.exec(line))) {
        push(fallbackSymbols, lineNo, "class", `class ${m[1]}`);
      }
    }
  } else if (ext === ".py") {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lineNo = i + 1;
      let m;
      if ((m = /^@(?:app|router)\.(get|post|put|patch|delete)\(\s*["']([^"']+)["']/i.exec(line))) {
        push(symbols, lineNo, "route", `${m[1].toUpperCase()} ${m[2]}`);
      } else if ((m = /^class\s+([A-Za-z0-9_]+)/.exec(line))) {
        push(symbols, lineNo, "class", `class ${m[1]}`);
      } else if ((m = /^(?:async\s+)?def\s+([A-Za-z0-9_]+)\s*\(([^)]*)\)/.exec(line))) {
        push(symbols, lineNo, "fn", `def ${m[1]}(${compactParams(m[2])})`);
      }
    }
  } else if (ext === ".go") {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lineNo = i + 1;
      let m;
      if ((m = /^func\s+(?:\([^)]+\)\s+)?([A-Za-z0-9_]+)\s*\(([^)]*)\)/.exec(line))) {
        push(symbols, lineNo, "fn", `func ${m[1]}(${compactParams(m[2])})`);
      } else if ((m = /^type\s+([A-Za-z0-9_]+)\s+(struct|interface)\b/.exec(line))) {
        push(symbols, lineNo, m[2], `type ${m[1]} ${m[2]}`);
      }
    }
  } else if (ext === ".rs") {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lineNo = i + 1;
      let m;
      if ((m = /^pub(?:\([^)]+\))?\s+(?:async\s+)?fn\s+([A-Za-z0-9_]+)/.exec(line))) {
        push(symbols, lineNo, "fn", `pub fn ${m[1]}`);
      } else if ((m = /^pub(?:\([^)]+\))?\s+(struct|enum|trait)\s+([A-Za-z0-9_]+)/.exec(line))) {
        push(symbols, lineNo, m[1], `pub ${m[1]} ${m[2]}`);
      }
    }
  } else if (ext === ".md" || ext === ".mdx") {
    for (let i = 0; i < lines.length; i += 1) {
      const m = /^(#{1,2})\s+(.+)$/.exec(lines[i]);
      if (m) {
        push(symbols, i + 1, "heading", `${m[1]} ${m[2].trim()}`);
      }
    }
  }

  return symbols.length > 0 ? symbols : fallbackSymbols;
}

function readPackageSummary(rootDir) {
  const pkgPath = path.join(rootDir, "package.json");
  if (!fs.existsSync(pkgPath)) return null;
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    return {
      name: pkg.name ?? null,
      scripts: pkg.scripts ? Object.keys(pkg.scripts) : [],
      main: pkg.main ?? null,
      bin: typeof pkg.bin === "string" ? pkg.bin : pkg.bin ? Object.keys(pkg.bin) : null,
    };
  } catch {
    return null;
  }
}

export function buildSkeleton(options = {}) {
  const rootDir = path.resolve(options.cwd ?? process.cwd());
  const targetDir = options.dir ? path.resolve(rootDir, options.dir) : rootDir;
  const maxFiles = options.maxFiles ?? 200;
  const maxSymbols = options.maxSymbols ?? 25;
  const includeTests = Boolean(options.includeTests);
  const includeDocs = Boolean(options.includeDocs);

  if (!fs.existsSync(targetDir)) {
    throw new Error(`Target directory does not exist: ${targetDir}`);
  }

  const ignoredNames = loadSimpleIgnorePatterns(rootDir);
  const matchedFiles = [];
  let skippedTestFiles = 0;

  function visit(currentDir) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, "/");

      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name) || ignoredNames.has(entry.name)) continue;
        visit(fullPath);
        continue;
      }

      if (!entry.isFile() || ignoredNames.has(entry.name)) continue;

      const ext = path.extname(entry.name).toLowerCase();
      const isCode = CODE_EXTENSIONS.has(ext);
      const isDoc = includeDocs && (ext === ".md" || ext === ".mdx");
      if (!isCode && !isDoc) continue;

      if (!includeTests && isTestFile(relPath)) {
        skippedTestFiles += 1;
        continue;
      }

      let stat;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        continue;
      }
      if (stat.size > MAX_FILE_BYTES) continue;

      matchedFiles.push({ fullPath, relPath });
    }
  }

  visit(targetDir);

  const truncated = matchedFiles.length > maxFiles;
  const selectedFiles = matchedFiles.slice(0, maxFiles);

  let rawTokens = 0;
  const entries = [];

  for (const file of selectedFiles) {
    let content;
    try {
      content = fs.readFileSync(file.fullPath, "utf8");
    } catch {
      continue;
    }
    const tokens = estimateTokens(content);
    rawTokens += tokens;

    const lineCount = content.split(/\r?\n/).length;
    const symbols = extractSymbols(file.relPath, content, maxSymbols);

    entries.push({
      file: file.relPath,
      lines: lineCount,
      rawTokens: tokens,
      symbols,
    });
  }

  const packageSummary = readPackageSummary(rootDir);

  const draftReport = {
    rootDir,
    scope: options.dir ?? ".",
    packageSummary,
    stats: {
      totalMatchedFiles: matchedFiles.length,
      includedFiles: entries.length,
      skippedTestFiles,
      truncated,
      rawTokens,
      skeletonTokens: 0,
      savedPercent: 0,
    },
    files: entries,
  };

  // Measure actual Markdown skeleton token footprint
  const rendered = formatMarkdown(draftReport, { omitTelemetry: true });
  const skeletonTokens = estimateTokens(rendered);
  const savedPercent =
    rawTokens > 0 ? Number((Math.max(0, 1 - skeletonTokens / rawTokens) * 100).toFixed(1)) : 0;

  draftReport.stats.skeletonTokens = skeletonTokens;
  draftReport.stats.savedPercent = savedPercent;

  return draftReport;
}

export function formatMarkdown(report, { omitTelemetry = false } = {}) {
  const lines = [];
  lines.push(`# Repo Skeleton (\`${report.scope}\`)`);

  if (!omitTelemetry) {
    lines.push(
      `> **Files:** ${report.stats.includedFiles} included${report.stats.skippedTestFiles ? `, ${report.stats.skippedTestFiles} test file(s) skipped` : ""}${report.stats.truncated ? ` (truncated from ${report.stats.totalMatchedFiles})` : ""} | **Tokens:** ~${report.stats.rawTokens.toLocaleString("en-US")} raw -> ~${report.stats.skeletonTokens.toLocaleString("en-US")} skeleton (**${report.stats.savedPercent}% saved**)`,
    );
  }

  if (report.packageSummary) {
    const parts = [];
    if (report.packageSummary.name) parts.push(`pkg: \`${report.packageSummary.name}\``);
    if (report.packageSummary.scripts.length > 0) {
      parts.push(`scripts: \`${report.packageSummary.scripts.join("`, `")}\``);
    }
    if (report.packageSummary.main) parts.push(`main: \`${report.packageSummary.main}\``);
    if (parts.length > 0) {
      lines.push(`- **package.json:** ${parts.join(" | ")}`);
    }
  }

  lines.push("");

  if (report.files.length === 0) {
    lines.push("No matching source files found.");
    return lines.join("\n");
  }

  for (const item of report.files) {
    lines.push(`- **\`${item.file}\`** (${item.lines}L)`);
    if (item.symbols.length === 0) {
      lines.push("  - *(no top-level symbols detected)*");
    } else {
      for (const sym of item.symbols) {
        lines.push(`  - \`L${sym.line}\` ${sym.signature}`);
      }
    }
  }

  return lines.join("\n");
}

function printHelp() {
  console.log(`Usage: node build-skeleton.mjs [options]

Options:
  --cwd <path>          Target repository path (default: current directory)
  --dir <subpath>       Scope extraction to a subdirectory (e.g. src)
  --max-files <n>       Maximum files to include (default: 200)
  --max-symbols <n>     Maximum symbols per file (default: 25)
  --include-tests       Include test files (skipped by default)
  --include-docs        Include top Markdown headings
  --format <md|json>    Output format (default: md)
  -h, --help            Show this help message`);
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  const entry = path.resolve(process.argv[1]);
  const self = path.resolve(fileURLToPath(import.meta.url));
  return process.platform === "win32"
    ? entry.toLowerCase() === self.toLowerCase()
    : entry === self;
}

if (isExecutedDirectly()) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      printHelp();
      process.exit(0);
    }
    const report = buildSkeleton(options);
    if (options.format === "json") {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatMarkdown(report));
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
