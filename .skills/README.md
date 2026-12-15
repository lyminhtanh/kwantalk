# Project skills

Vendored copies of every global skill this project has used, so future
work on any machine can load them from the repo alone. Read the named
`SKILL.md` before invoking the skill; sibling files in the same folder
(formats, mechanics) belong with it.

| Skill | Use in this project |
|---|---|
| `orchestrator-pool/` | Multi-agent pool: worktree per task, floor of 3, merge on green required checks, PO cadences |
| `screenshot-audit-pool/` | Screenshot/UI audits split across agents by screen (Settings, Assistant, Player, Library rounds) |
| `grill-with-docs/` | Relentless decision interview that also writes ADRs/glossary as decisions land |
| `grilling/` | The interview procedure grill-with-docs runs (design tree, frontier rounds) |
| `domain-modeling/` | Glossary sharpening + ADR discipline used alongside grilling |
| `wireframe/` | Draw the decided screen as a theme-aware phone-frame widget before building |
| `widgets/` | `<mcwidget>` inline rendering rules and theme variables the wireframe/audits draw with |
| `writing-for-agents/` | How these skill files themselves are written (pointers, hierarchy, pruning) |

Copied verbatim from the operator's global skill stores
(`~/.kiro/crew/skills/`, `~/.agents/skills/`) on 2026-12-16. When a
global skill changes, refresh its folder here in the same change.
