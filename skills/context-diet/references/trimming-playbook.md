# Context Trimming Playbook

Use these rules when compressing instruction files (`CLAUDE.md`, `AGENTS.md`,
`GEMINI.md`, `.cursorrules`, `SKILL.md`) so token savings never come at the cost
of broken agent behavior.

## What to Keep (High Signal)
- **Exact commands**: build, test, lint, typecheck, and dev commands that differ
  from standard defaults.
- **Hard invariants & gotchas**: non-obvious architecture rules, banned APIs,
  migration constraints, security boundaries, and known pitfalls.
- **Trigger descriptions**: crisp 1–2 sentence `description` fields in `SKILL.md`
  telling the agent *when* to activate the skill.
- **Pointers**: short relative links to deeper docs (`docs/`, `references/`)
  with a one-line cue on *when* to read each file.

## What to Cut or Move (High Waste)
- **Generic coding advice**: "Write clean, readable, well-tested code", "Follow
  SOLID principles", "Use meaningful variable names." Models already know this.
- **Long inline examples (>30 lines)**: Move into `examples/` or `references/`
  and link to them.
- **Cross-file copy-paste**: If `CLAUDE.md`, `AGENTS.md`, and `.cursorrules`
  repeat the same 400 lines, keep one shared source and link to it.
- **Directory listings that go stale**: Replace manual file trees with a quick
  command (such as `repo-skeleton`) or a 3–5 line top-level architecture note.
- **Verbose prose**: Convert 5-sentence paragraphs into tight imperative bullets.

## Recommended Token Budgets
- **Root always-on instructions (combined):** `< 1,500` tokens (hard cap `< 2,500`)
- **`SKILL.md` frontmatter `description`:** `25–80` tokens (concise triggers)
- **`SKILL.md` body:** `< 1,200` tokens (move reference tables to `references/`)
- **Always add ignore rules** (`.aiignore` / `.cursorignore`) for:
  - Lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`)
  - Build outputs (`dist/`, `build/`, `.next/`, `out/`, `coverage/`)
  - Large generated schemas, SQL dumps, minified bundles (`*.min.js`), and raw
    JSON/CSV test fixtures (`> 50 KB`)
