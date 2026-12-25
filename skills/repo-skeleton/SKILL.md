---
name: repo-skeleton
description: >-
  Generate an ultra-compact symbol and entrypoint map of a codebase to explore
  unfamiliar repositories using 90%+ fewer tokens. Use this skill when starting
  work on a new codebase, locating where features or routes live without reading
  dozens of full files, or refreshing an architectural overview.
---

# Repo Skeleton

Build a lightweight symbol map (exports, functions, classes, types, routes, and
exact line numbers) before opening full source files so you spend tokens only on
the lines that matter.

## Workflow

### 1. Generate the Compact Skeleton

Run the bundled zero-dependency extractor from the repository root (pass
`--dir <subpath>` to focus on one package/folder in large monorepos):

```bash
node ./scripts/build-skeleton.mjs
```

> Resolve `./scripts/build-skeleton.mjs` relative to this skill directory when
> invoking it from a target repository. Useful flags:
> - `--dir src` — scope output to a subdirectory
> - `--include-tests` — include test files (omitted by default to save tokens)
> - `--include-docs` — include top Markdown headings
> - `--format json` — structured output for programmatic inspection

### 2. Navigate Using Line Numbers First

Use the skeleton output to:
- Identify exact scripts from the `package.json` header (`test`, `build`, `lint`).
- Locate the 1–3 relevant files and symbol line numbers (`L42`, `L118`) directly.
- Read only the targeted line ranges around those symbols instead of opening
  entire files or running broad directory-wide searches.

### 3. Report Savings When Helpful

When the user asks for a codebase overview or token-efficient exploration,
include the measured compression header (`Raw -> Skeleton`, `% saved`) and keep
your architectural summary tied strictly to verified symbols from the output.
