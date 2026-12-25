#!/usr/bin/env node

/**
 * context-diet: Deterministic auditor for AI agent context & token overhead.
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
]);

const ALWAYS_ON_FILENAMES = new Set([
  "CLAUDE.md",
  "CLAUDE.local.md",
  "AGENTS.md",
  "GEMINI.md",
  ".cursorrules",
  ".windsurfrules",
  ".clinerules",
  "copilot-instructions.md",
]);

const IGNORE_FILES = [".aiignore", ".cursorignore", ".claudeignore", ".geminiignore"];

const LOCKFILES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "Cargo.lock",
  "poetry.lock",
  "uv.lock",
  "composer.lock",
  "Gemfile.lock",
]);

const GENERIC_FILLER_PATTERNS = [
  /write clean(?:,\s*maintainable)? code/i,
  /follow (?:software engineering )?best practices/i,
  /use meaningful (?:variable|function) names/i,
  /handle errors? gracefully/i,
  /ensure code is well[- ]documented/i,
  /keep functions? small and focused/i,
];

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
    turns: 50,
    budget: 2500,
    heavyKb: 80,
    format: "md",
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case "--cwd":
        options.cwd = path.resolve(requireValue(argv, ++i, "--cwd"));
        break;
      case "--turns": {
        const raw = requireValue(argv, ++i, "--turns");
        const parsed = Number.parseInt(raw, 10);
        if (Number.isNaN(parsed) || parsed <= 0) {
          throw new Error(`Invalid --turns "${raw}". Must be a positive integer.`);
        }
        options.turns = parsed;
        break;
      }
      case "--budget": {
        const raw = requireValue(argv, ++i, "--budget");
        const parsed = Number.parseInt(raw, 10);
        if (Number.isNaN(parsed) || parsed <= 0) {
          throw new Error(`Invalid --budget "${raw}". Must be a positive integer.`);
        }
        options.budget = parsed;
        break;
      }
      case "--heavy-kb": {
        const raw = requireValue(argv, ++i, "--heavy-kb");
        const parsed = Number.parseInt(raw, 10);
        if (Number.isNaN(parsed) || parsed <= 0) {
          throw new Error(`Invalid --heavy-kb "${raw}". Must be a positive integer.`);
        }
        options.heavyKb = parsed;
        break;
      }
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

/**
 * Transparent ~4 chars/token heuristic for English + code.
 */
export function estimateTokens(text) {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function parseFrontmatter(content) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(content);
  if (!match) return { frontmatter: null, body: content };
  const raw = match[1];
  const body = content.slice(match[0].length);
  const fields = {};

  let currentKey = null;
  let blockLines = [];

  const flush = () => {
    if (currentKey) {
      fields[currentKey] = blockLines.join(" ").replace(/\s+/g, " ").trim();
    }
    currentKey = null;
    blockLines = [];
  };

  for (const line of raw.split(/\r?\n/)) {
    const keyMatch = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (keyMatch && !/^\s/.test(line)) {
      flush();
      const key = keyMatch[1];
      const val = keyMatch[2].trim();
      if (val === ">" || val === ">-" || val === "|" || val === "|-") {
        currentKey = key;
        blockLines = [];
      } else {
        fields[key] = val.replace(/^["']|["']$/g, "");
      }
    } else if (currentKey) {
      blockLines.push(line.trim());
    }
  }
  flush();

  return { frontmatter: fields, body };
}

export function extractCodeFences(content) {
  const fences = [];
  const lines = content.split(/\r?\n/);
  let inFence = false;
  let startLine = 0;
  let fenceLines = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*`{3,}/.test(line)) {
      if (!inFence) {
        inFence = true;
        startLine = i + 1;
        fenceLines = [];
      } else {
        fences.push({
          startLine,
          lineCount: fenceLines.length,
          chars: fenceLines.join("\n").length,
        });
        inFence = false;
        fenceLines = [];
      }
    } else if (inFence) {
      fenceLines.push(line);
    }
  }

  return fences;
}

export function extractRelativeLinks(content) {
  const links = [];
  const regex = /\[[^\]]+\]\((\.[^)#\s]+)(?:#[^)\s]*)?\)/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    links.push(match[1]);
  }
  return links;
}

function normalizeParagraph(text) {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function isRuleDirFile(relPath) {
  const norm = relPath.replace(/\\/g, "/");
  return (
    /(?:^|\/)\.(?:cursor|agents|claude|windsurf)\/rules\/.+\.(?:md|mdc)$/i.test(norm) ||
    norm === ".github/copilot-instructions.md"
  );
}

function isInstructionFile(relPath) {
  const norm = relPath.replace(/\\/g, "/");
  const base = path.basename(norm);
  if (base === "copilot-instructions.md" && !norm.endsWith(".github/copilot-instructions.md")) {
    return false;
  }
  return ALWAYS_ON_FILENAMES.has(base) || isRuleDirFile(norm);
}

function isSkillFile(relPath) {
  return path.basename(relPath) === "SKILL.md";
}

function walkRepo(rootDir, { heavyBytes }) {
  const instructionFiles = [];
  const skillFiles = [];
  const heavyFiles = [];
  const presentIgnoreFiles = [];

  for (const name of IGNORE_FILES) {
    if (fs.existsSync(path.join(rootDir, name))) {
      presentIgnoreFiles.push(name);
    }
  }

  function visit(currentDir) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, "/");

      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        visit(fullPath);
        continue;
      }

      if (!entry.isFile()) continue;

      let stat;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        continue;
      }

      if (isSkillFile(relPath)) {
        skillFiles.push({ fullPath, relPath, bytes: stat.size });
      } else if (isInstructionFile(relPath)) {
        instructionFiles.push({ fullPath, relPath, bytes: stat.size });
      }

      if (stat.size >= heavyBytes) {
        heavyFiles.push({
          file: relPath,
          bytes: stat.size,
          kb: Number((stat.size / 1024).toFixed(1)),
          estimatedTokens: Math.ceil(stat.size / 4),
          isLockfile: LOCKFILES.has(entry.name),
        });
      }
    }
  }

  visit(rootDir);

  heavyFiles.sort((a, b) => b.bytes - a.bytes);
  instructionFiles.sort((a, b) => a.relPath.localeCompare(b.relPath));
  skillFiles.sort((a, b) => a.relPath.localeCompare(b.relPath));

  return { instructionFiles, skillFiles, heavyFiles, presentIgnoreFiles };
}

export function auditContext(options = {}) {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const turns = options.turns ?? 50;
  const budget = options.budget ?? 2500;
  const heavyBytes = (options.heavyKb ?? 80) * 1024;

  if (!fs.existsSync(cwd)) {
    throw new Error(`Directory does not exist: ${cwd}`);
  }

  const { instructionFiles, skillFiles, heavyFiles, presentIgnoreFiles } = walkRepo(cwd, {
    heavyBytes,
  });

  const findings = [];
  const analyzedInstructions = [];
  const analyzedSkills = [];
  const paragraphMap = new Map();

  // 1. Analyze always-on / scoped instruction files
  let rootAlwaysOnTokens = 0;

  for (const item of instructionFiles) {
    const content = fs.readFileSync(item.fullPath, "utf8");
    const tokens = estimateTokens(content);
    const lines = content.split(/\r?\n/).length;
    const isRoot =
      !item.relPath.includes("/") ||
      item.relPath === ".github/copilot-instructions.md" ||
      /^\.(?:cursor|agents|claude|windsurf)\/rules\//.test(item.relPath);

    if (isRoot) rootAlwaysOnTokens += tokens;

    const fences = extractCodeFences(content);
    const largeFences = fences.filter((f) => f.lineCount > 40);
    const fillerHits = GENERIC_FILLER_PATTERNS.filter((re) => re.test(content)).length;

    analyzedInstructions.push({
      file: item.relPath,
      scope: isRoot ? "root-always-on" : "directory-scoped",
      lines,
      tokens,
      projectedSessionTokens: isRoot ? tokens * turns : null,
      largeCodeBlocks: largeFences.length,
    });

    if (isRoot && tokens > 3000) {
      findings.push({
        severity: "high",
        rule: "instruction-bloat",
        file: item.relPath,
        message: `Root instruction file is ~${tokens.toLocaleString("en-US")} tokens (~${(tokens * turns).toLocaleString("en-US")} tokens over ${turns} turns). Split details into linked docs/references.`,
      });
    } else if (isRoot && tokens > 1500) {
      findings.push({
        severity: "medium",
        rule: "instruction-bloat",
        file: item.relPath,
        message: `Root instruction file is ~${tokens.toLocaleString("en-US")} tokens (~${(tokens * turns).toLocaleString("en-US")} tokens over ${turns} turns). Consider trimming or moving reference details out.`,
      });
    }

    for (const fence of largeFences) {
      findings.push({
        severity: "medium",
        rule: "inline-code-bloat",
        file: item.relPath,
        message: `Large inline code block (${fence.lineCount} lines at line ${fence.startLine}) loaded in instructions; move to a script or examples/ file.`,
      });
    }

    if (fillerHits >= 2) {
      findings.push({
        severity: "low",
        rule: "generic-filler",
        file: item.relPath,
        message: `Contains ${fillerHits} generic best-practice platitudes that models already follow; cut them to save tokens.`,
      });
    }

    // Track substantial paragraphs for cross-file duplication detection
    const paragraphs = content.split(/\r?\n\s*\r?\n/);
    for (const para of paragraphs) {
      const norm = normalizeParagraph(para);
      if (norm.length < 140) continue;
      if (!paragraphMap.has(norm)) paragraphMap.set(norm, new Set());
      paragraphMap.get(norm).add(item.relPath);
    }
  }

  // Combined root budget check
  if (rootAlwaysOnTokens > budget * 2) {
    findings.push({
      severity: "high",
      rule: "always-on-budget-exceeded",
      file: null,
      message: `Combined root always-on instructions total ~${rootAlwaysOnTokens.toLocaleString("en-US")} tokens/turn (~${(rootAlwaysOnTokens * turns).toLocaleString("en-US")} over ${turns} turns), more than 2x the ${budget} token budget.`,
    });
  } else if (rootAlwaysOnTokens > budget) {
    findings.push({
      severity: "medium",
      rule: "always-on-budget-exceeded",
      file: null,
      message: `Combined root always-on instructions total ~${rootAlwaysOnTokens.toLocaleString("en-US")} tokens/turn (budget: ${budget}).`,
    });
  }

  // Duplicate blocks across instruction files
  let duplicateBlockCount = 0;
  let duplicateTokensWasted = 0;
  const duplicatePairs = new Set();

  for (const [normPara, filesSet] of paragraphMap.entries()) {
    if (filesSet.size > 1) {
      duplicateBlockCount += 1;
      duplicateTokensWasted += estimateTokens(normPara) * (filesSet.size - 1);
      duplicatePairs.add([...filesSet].sort().join(" <-> "));
    }
  }

  if (duplicateBlockCount > 0) {
    findings.push({
      severity: duplicateTokensWasted >= 300 ? "high" : "medium",
      rule: "duplicate-instructions",
      file: null,
      message: `${duplicateBlockCount} duplicated block(s) (~${duplicateTokensWasted} wasted tokens/turn) across: ${[...duplicatePairs].join("; ")}. Keep one canonical file and link to it.`,
    });
  }

  // 2. Analyze SKILL.md files
  let totalSkillIndexTokens = 0;

  for (const item of skillFiles) {
    const content = fs.readFileSync(item.fullPath, "utf8");
    const { frontmatter, body } = parseFrontmatter(content);
    const totalTokens = estimateTokens(content);
    const descText = frontmatter?.description ?? "";
    const descTokens = estimateTokens(descText);
    totalSkillIndexTokens += descTokens + 15;

    const fences = extractCodeFences(body);
    const codeLines = fences.reduce((sum, f) => sum + f.lineCount, 0);
    const links = extractRelativeLinks(body);
    const skillDir = path.dirname(item.fullPath);
    const brokenLinks = links.filter((rel) => !fs.existsSync(path.resolve(skillDir, rel)));

    analyzedSkills.push({
      file: item.relPath,
      name: frontmatter?.name ?? null,
      descriptionTokens: descTokens,
      totalTokens,
      codeLines,
      brokenLinks,
    });

    if (!frontmatter?.name || !frontmatter?.description) {
      findings.push({
        severity: "medium",
        rule: "skill-frontmatter",
        file: item.relPath,
        message: "SKILL.md is missing required `name` or `description` YAML frontmatter.",
      });
    } else if (descTokens > 120) {
      findings.push({
        severity: "medium",
        rule: "skill-description-bloat",
        file: item.relPath,
        message: `Skill description is ~${descTokens} tokens (injected on every turn). Aim for 25-80 tokens.`,
      });
    }

    if (totalTokens > 3000) {
      findings.push({
        severity: "high",
        rule: "skill-body-bloat",
        file: item.relPath,
        message: `SKILL.md is ~${totalTokens.toLocaleString("en-US")} tokens. Move detailed docs/tables into references/ for progressive disclosure.`,
      });
    } else if (totalTokens > 1500) {
      findings.push({
        severity: "medium",
        rule: "skill-body-bloat",
        file: item.relPath,
        message: `SKILL.md is ~${totalTokens.toLocaleString("en-US")} tokens. Consider offloading bulky sections to references/.`,
      });
    }

    if (brokenLinks.length > 0) {
      findings.push({
        severity: "high",
        rule: "broken-skill-link",
        file: item.relPath,
        message: `Broken relative link(s) in SKILL.md: ${brokenLinks.join(", ")}.`,
      });
    }
  }

  // 3. Heavy repo traps & ignore hygiene
  const topHeavy = heavyFiles.slice(0, 10);
  if (topHeavy.length > 0 && presentIgnoreFiles.length === 0) {
    const largest = topHeavy[0];
    findings.push({
      severity: topHeavy.length >= 5 || largest.kb >= 300 ? "medium" : "low",
      rule: "missing-ai-ignore",
      file: null,
      message: `Found ${heavyFiles.length} heavy file(s) (>=${options.heavyKb ?? 80} KB, largest: ${largest.file} at ${largest.kb} KB / ~${largest.estimatedTokens.toLocaleString("en-US")} tokens) with no .aiignore/.cursorignore file.`,
    });
  }

  const totalPerTurnTokens = rootAlwaysOnTokens + totalSkillIndexTokens;
  const counts = {
    high: findings.filter((f) => f.severity === "high").length,
    medium: findings.filter((f) => f.severity === "medium").length,
    low: findings.filter((f) => f.severity === "low").length,
  };

  let grade = "LEAN";
  if (counts.high > 0) grade = "BLOATED";
  else if (counts.medium > 0) grade = "TRIM RECOMMENDED";

  return {
    cwd,
    grade,
    turns,
    budget,
    summary: {
      instructionFileCount: analyzedInstructions.length,
      skillFileCount: analyzedSkills.length,
      rootAlwaysOnTokens,
      skillIndexTokens: totalSkillIndexTokens,
      totalPerTurnTokens,
      projectedSessionTokens: totalPerTurnTokens * turns,
      presentIgnoreFiles,
      heavyFileCount: heavyFiles.length,
    },
    counts,
    instructions: analyzedInstructions,
    skills: analyzedSkills,
    heavyFiles: topHeavy,
    findings,
  };
}

export function formatMarkdown(report) {
  const lines = [];
  lines.push(`# Context Diet Report — **${report.grade}**`);
  lines.push("");
  lines.push(
    `- **Estimated Always-On Overhead:** ~${report.summary.totalPerTurnTokens.toLocaleString("en-US")} tokens/turn (~${report.summary.projectedSessionTokens.toLocaleString("en-US")} tokens over ${report.turns} turns)`,
  );
  lines.push(
    `- **Files Scanned:** ${report.summary.instructionFileCount} instruction file(s), ${report.summary.skillFileCount} skill(s), ${report.summary.heavyFileCount} heavy repo file(s)`,
  );
  lines.push(
    `- **Ignore Files Present:** ${report.summary.presentIgnoreFiles.length > 0 ? report.summary.presentIgnoreFiles.join(", ") : "none"}`,
  );
  lines.push(
    `- **Findings:** ${report.counts.high} high, ${report.counts.medium} medium, ${report.counts.low} low`,
  );
  lines.push("");

  if (report.instructions.length > 0) {
    lines.push("## Instruction Files");
    for (const inst of report.instructions) {
      lines.push(
        `- \`${inst.file}\` (${inst.scope}): ~${inst.tokens.toLocaleString("en-US")} tokens (${inst.lines} lines)`,
      );
    }
    lines.push("");
  }

  if (report.skills.length > 0) {
    lines.push("## Skills (`SKILL.md`)");
    for (const sk of report.skills) {
      lines.push(
        `- \`${sk.file}\`: ~${sk.totalTokens.toLocaleString("en-US")} tokens total (description: ~${sk.descriptionTokens} tokens)`,
      );
    }
    lines.push("");
  }

  if (report.findings.length === 0) {
    lines.push("No context bloat issues detected.");
    return lines.join("\n");
  }

  for (const sev of ["high", "medium", "low"]) {
    const group = report.findings.filter((f) => f.severity === sev);
    if (group.length === 0) continue;
    lines.push(`## ${sev.toUpperCase()} (${group.length})`);
    for (const item of group) {
      const loc = item.file ? `\`${item.file}\` — ` : "";
      lines.push(`- ${loc}**[${item.rule}]** ${item.message}`);
    }
    lines.push("");
  }

  if (report.heavyFiles.length > 0) {
    lines.push("## Top Heavy Files (Ignore Candidates)");
    for (const hf of report.heavyFiles.slice(0, 5)) {
      lines.push(
        `- \`${hf.file}\` — ${hf.kb} KB (~${hf.estimatedTokens.toLocaleString("en-US")} tokens)${hf.isLockfile ? " [lockfile]" : ""}`,
      );
    }
  }

  return lines.join("\n").trimEnd();
}

function printHelp() {
  console.log(`Usage: node audit-context.mjs [options]

Options:
  --cwd <path>        Target repository path (default: current directory)
  --turns <n>         Session turn count for projected token cost (default: 50)
  --budget <n>        Root always-on token budget threshold (default: 2500)
  --heavy-kb <n>      File size threshold in KB for heavy repo traps (default: 80)
  --format <md|json>  Output format (default: md)
  -h, --help          Show this help message`);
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
    const report = auditContext(options);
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
