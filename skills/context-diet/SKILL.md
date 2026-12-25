---
name: context-diet
description: >-
  Audit and shrink AI agent context files to save tokens on every turn. Use this
  skill when the user asks to reduce token usage, audit CLAUDE.md, AGENTS.md,
  GEMINI.md, .cursorrules, or SKILL.md files for bloat and duplication, apply
  progressive disclosure, or find oversized repo files that need .aiignore or
  .cursorignore rules.
---

# Context Diet

Measure and reduce the token footprint loaded into AI coding agents on every
turn—without losing critical project constraints or behavioral rules.

## Workflow

### 1. Run the Context Audit Script

Execute the bundled zero-dependency auditor from the repository root:

```bash
node ./scripts/audit-context.mjs --format json
```

> Resolve `./scripts/audit-context.mjs` relative to this skill directory when
> invoking it from a target repository. Pass `--turns <n>` to adjust the session
> cost projection (default: `50` turns).

Review the JSON output for:
- **Always-on cost**: total estimated tokens across root instruction files
  (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.cursorrules`, `.github/copilot-instructions.md`,
  rules directories) and projected 50-turn cost.
- **Skill budgets**: `SKILL.md` frontmatter `description` size (injected on
  every turn) and body size (loaded on demand), plus broken relative links.
- **Duplication & bloat**: repeated paragraphs across multiple instruction files
  and large inline code blocks (`>40` lines).
- **Heavy repo traps**: large non-ignored files (`>80 KB`) that waste context if
  grepped or opened by an agent, and missing ignore files.

### 2. Plan High-Leverage Cuts (Never Delete Real Constraints)

Read [trimming-playbook.md](./references/trimming-playbook.md) before editing
any instruction file. Prioritize changes by token ROI:

1. **Deduplicate across agent files**: Keep one canonical source (for example,
   `AGENTS.md`) and replace copy-pasted duplicates in sibling files with concise
   references or agent-specific deltas only.
2. **Apply progressive disclosure**: Move long checklists, examples, and
   runbooks (>30 lines) out of root instructions or `SKILL.md` into linked
   `references/` or `docs/` files loaded only when needed.
3. **Strip generic filler**: Remove advice the model already follows by default
   ("write clean code", "handle errors gracefully") while keeping concrete
   project-specific commands, invariants, and anti-patterns.
4. **Block heavy repo traps**: Recommend or create `.cursorignore` / `.aiignore`
   rules for generated artifacts, lockfiles, and giant fixtures if missing.

### 3. Present Proposal or Apply Edits

- If the user asked for an **audit only**, present the current token breakdown,
  top findings, and a concrete cut plan with estimated token savings.
- If the user asked to **optimize/refactor**, make the edits carefully while
  preserving every real project command, path, and safety constraint.

### 4. Re-Run the Script & Prove Savings

After making edits, run `audit-context.mjs` again and report a clear **Before vs.
After** table showing:
- Always-on tokens/turn (before -> after, `%` saved)
- Projected 50-turn savings
- Exact files moved/trimmed and any new ignore rules added
