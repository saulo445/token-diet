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

### Example Output (`repo-skeleton`)

```markdown
# Repo Skeleton (`.`)
> **Files:** 24 included, 11 test file(s) skipped | **Tokens:** ~41,200 raw -> ~1,480 skeleton (**96.4% saved**)
- **package.json:** pkg: `acme-api` | scripts: `dev`, `build`, `test`, `lint`

- **`src/routes/orders.ts`** (184L)
  - `L14` export interface OrderInput
  - `L29` POST /api/orders
  - `L64` GET /api/orders/:id
  - `L102` export fn createOrder(input: OrderInput)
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
