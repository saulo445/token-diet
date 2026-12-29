![token-diet](./docs/banner.jpg)

# token-diet

[![CI](https://github.com/saulo445/token-diet/actions/workflows/ci.yml/badge.svg)](https://github.com/saulo445/token-diet/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js 18+](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](./package.json)

Two open-source, zero-dependency **Agent Skills** (`SKILL.md`) that measurably cut token burn in AI coding agents — tackling both **always-on context bloat** and **codebase exploration overhead**.

Works with **Antigravity**, **Claude Code**, **Cursor**, **Codex**, **Gemini CLI**, and any agent supporting the [Agent Skills](https://agentskills.io) standard.

---

## Included Skills

### 1. `context-diet` — Shrink Always-On Token Overhead
Every turn re-sends your root instruction files (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.cursorrules`, `.github/copilot-instructions.md`) and skill descriptions. A bloated 3,000-token file quietly burns **150,000+ tokens** across a 50-turn session.

`context-diet` runs a deterministic Node.js auditor (`audit-context.mjs`) that:
- Measures estimated tokens/turn and projected 50-turn session cost.
- Detects copy-pasted duplicates across multiple instruction files (`CLAUDE.md` ↔ `AGENTS.md` ↔ `.cursorrules`).
- Flags oversized `SKILL.md` descriptions/bodies, broken relative links, and giant inline code fences (`>40` lines).
- Identifies heavy repo context traps (`>80 KB` fixtures, lockfiles, generated bundles) missing `.aiignore` / `.cursorignore` protection.
- Guides the agent to compress instructions without losing hard constraints, proving savings with a **Before vs. After** report.

### 2. `repo-skeleton` — Explore Codebases Using 90%+ Fewer Tokens
Instead of opening 15 full source files to locate where a feature or endpoint lives, `repo-skeleton` runs `build-skeleton.mjs` to generate an ultra-compact symbol map (exports, functions, classes, types, API routes, `package.json` scripts, and exact `L<line>` numbers) across **JS/TS/JSX/TSX**, **Python**, **Go**, and **Rust** — complete with measured raw-vs-skeleton token savings.

---

## Installation

### Option 1: Using the Skills CLI

```bash
npx skills add saulo445/token-diet
```

### Option 2: Manual Install (Project or Global)

Copy one or both folders from `skills/` into your agent's skills directory:

- **Antigravity / Cursor / Codex:** `.agents/skills/context-diet/` and `.agents/skills/repo-skeleton/`
- **Claude Code:** `.claude/skills/context-diet/` and `.claude/skills/repo-skeleton/`

> **Requirements:** Node.js 18+ (zero external npm dependencies).

---

## Usage

### With Your AI Agent

- *"Run a context diet audit on this repo and show me how many tokens we can save."*
- *"Trim our `CLAUDE.md` and `AGENTS.md` without losing any project rules."*
- *"Build a repo skeleton of `src/` before we start refactoring auth."*

### Standalone CLI

```bash
# Audit always-on instructions, SKILL.md budgets, duplicates, and heavy repo traps
node skills/context-diet/scripts/audit-context.mjs

# Output JSON with custom 100-turn projection
node skills/context-diet/scripts/audit-context.mjs --turns 100 --format json

# Generate a compact symbol map of the current repository (skips tests by default)
node skills/repo-skeleton/scripts/build-skeleton.mjs

# Scope to a subfolder or include tests/docs
node skills/repo-skeleton/scripts/build-skeleton.mjs --dir src --include-docs
```

### Measured Real-World Benchmarks

Verified via the reproducible [Benchmark workflow](./.github/workflows/benchmark.yml) (`~4 chars/token` heuristic):

| Repository | Language | Files Scanned (Tests Skipped) | Raw Tokens | Skeleton Tokens | Saved | `context-diet` Finding |
| :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| `honojs/hono` (`src/`, `e5918fd`) | TypeScript | 157 (111) | ~196,443 | ~8,208 | **95.8%** | 8 heavy files (>=80 KB) |
| `expressjs/express` (`43fca52`) | JavaScript | 50 (92) | ~27,854 | ~1,246 | **95.5%** | 1 heavy file |
| `colinhacks/zod` (`43ef188`) | TypeScript | 200+ (207) | ~150,441 | ~7,039 | **95.3%** | ~5,982 tokens/turn root instruction file, 36 heavy files |
| `fastapi/fastapi` (`daed8bb`) | Python | 200+ (688) | ~25,476 | ~7,540 | **70.4%** | 60 heavy files (>=80 KB) |

### Real Output Excerpt (`honojs/hono` `src/`)

```markdown
# Repo Skeleton (`src`)
> **Files:** 157 included, 111 test file(s) skipped | **Tokens:** ~196,443 raw -> ~8,208 skeleton (**95.8% saved**)
- **package.json:** pkg: `hono` | scripts: `test`, `test:watch`, `check`, `lint`, `build`, ... | main: `dist/index.js`

- **`src/client/client.ts`** (250L)
  - `L151` export const hc
- **`src/client/fetch-result-please.ts`** (101L)
  - `L14` export fn fetchRP(fetchRes: Response | Promise<Response>)
  - `L51` export class DetailedError
- **`src/client/utils.ts`** (131L)
  - `L11` export const mergePath(base: string, path: string) =>
  - `L22` export const replaceUrlParam(urlString: string, params: Record<strin...) =>
  - `L35` export const buildSearchParams(query: Record<string, string | string[]>) =>
```

---

## Repository Structure

```text
token-diet/
├── skills/
│   ├── context-diet/
│   │   ├── SKILL.md
│   │   ├── scripts/audit-context.mjs
│   │   └── references/trimming-playbook.md
│   └── repo-skeleton/
│       ├── SKILL.md
│       └── scripts/build-skeleton.mjs
├── tests/
│   ├── audit-context.test.mjs
│   └── build-skeleton.test.mjs
├── .github/workflows/ci.yml
├── package.json
└── LICENSE
```

## Running Tests

```bash
npm test
```

## Related Skills

- [**pre-pr-audit**](https://github.com/saulo445/pre-pr-audit) — Deterministic `git diff` audit before every Pull Request (secrets, focused tests, debug leftovers, lockfile drift, and evidence-based PR drafts).

## License

[MIT](./LICENSE)
