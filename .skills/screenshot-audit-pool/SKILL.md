---
name: screenshot-audit-pool
description: Split a whole-app screenshot + expert UI/UX audit across N parallel subagents by non-overlapping aspect (e.g. desktop chrome, mobile, detail panels), each producing screenshots and a scored report, then consolidate. Project-agnostic; reuse for any web app. Use when the user asks to screenshot/audit the whole app, review UI/UX as an expert, or assign several agents to disjoint screen scopes.
triggers: screenshot audit, audit UI UX, chụp màn hình đánh giá, whole app review, expert review, phân công agents screenshot
---

# Screenshot Audit Pool

N agents, N disjoint aspects, one consolidated report. The pattern that worked: 3 agents — A desktop chrome, B mobile, C detail panel — all on the orchestrator's model, local app first.

## Parameters (fill before spawning)

| Param | Meaning | Default / how to pick |
|---|---|---|
| `TARGET` | App URL and/or local repo + dev command | Local first (below) |
| `N` | Number of agents/aspects | 3 unless user says otherwise |
| `ASPECTS[]` | Non-overlapping screen scopes | Partition rules below |
| `LENS` | Expert standard | e.g. "Apple HIG", project design system |
| `OUT` | Shared artifact root | Must be a path every agent and the parent can read back — see Artifacts |
| `MODEL` | Subagent model | Always the orchestrator's model, passed explicitly via `model`. Omitting it silently ran a different model once and the runs were killed. Verify the model in the completion receipt. |
| `VIEWPORTS` | Per aspect | e.g. desktop 1440x900, mobile 390x844 + 360x740 |

## Partition aspects so nothing overlaps

Split by surface, not by issue type. Each agent owns screens; nobody else touches them.

- Default 3-way split for a typical app:
  - A — Desktop chrome: first load, header/topbar, sidebar/library, main canvas/empty state, zoom/fit, overflow (⋯) menu.
  - B — Mobile: small viewports (360 + 390 wide), collapsed header, drawer/library, bottom/floating bar, thumb zone, safe-area, iOS input zoom.
  - C — Detail surface: the main inspector/editor panel, context menus, dialogs, command palette, presentation/focus mode — populated states (select an item first).
- For N>3, keep splitting by surface: add e.g. settings dialogs, onboarding/first-run, empty/error states, each as its own aspect.
- State the exclusion in every brief ("KHÔNG đánh giá: ...") — overlap is prevented by naming what is forbidden, not just what is owned.
- One screen inventory, rotated: if only long-term/PO cadences exist, each audit session takes ONE flow/screen group. See the project's own inventory if one exists.

## Screenshot source: local first, live fallback

1. Prefer running the app locally from its repo. **NEVER run a bare `next dev` unbounded**: Turbopack holds native (Rust) memory — measured 12.7 GB RSS after 3h, and a single first compile of `/` blew past 3G and 6G caps (OOM-killed) and hit 9.8 GB uncapped without finishing. `--max-old-space-size` does NOT bound it (native memory is outside the V8 heap).
2. Start each local server through a cgroup-bounded launcher and give each agent a distinct port, but run **at most 2 dev servers at once** — three coexisting unbounded servers is what pushed a 32 GB host to critical. Pattern (Kwanmind): `/home/lmt/.kiro/crew/workspace/dev-bounded.sh <worktree> <port> <MemoryMax>` (systemd-run `MemoryMax`, `MemorySwapMax=0`); stop with `systemctl --user stop nextdev-<port>.service` as soon as that agent's captures are done. Port the pattern per project (path to node, binary path) rather than copying numbers blindly.
3. If a server is OOM-killed under its cap or recovers too slowly, fall back to the live URL (or a production build preview) instead of raising the cap blindly; the agent must record which URL it captured in its report. Avoid opening the heaviest route (`/`) when only other screens are in scope.
4. Capture with Playwright via bash (scrollWidth/DOM checks beat eyeballing): full-viewport PNG per state, minimum counts per aspect (A ≥5, B ≥5 across both widths, C ≥6 including context menu + one dialog + presentation).
5. Mobile: use device emulation (isMobile + touch) at two widths; check `scrollWidth <= clientWidth`, input font-size ≥16px, targets ≥44pt.
6. Parent teardown: after consolidation, verify no bounded dev unit is left running (`systemctl --user list-units 'nextdev-*'`) and no orphan `next-server` survives (`ps` check; orphans with PPID 1 have been seen living 6h). Report free RAM in the final message.

## Artifacts: shared root or they vanish

- Per-session scratch directories are reclaimed when that session ends. Two of three reports were lost this way and had to be re-shot.
- Write every PNG and report directly under the shared `OUT` root given in the brief, e.g. `OUT/A-<aspect>/`, `OUT/B-<aspect>/`, `OUT/C-<aspect>/`, each with its own `report.md`. Create the directory in the spawn brief; check files exist from the parent before consolidating.
- If an agent reports its required path is read-only, it must still deliver to a writable shared path and state the real path — never a private scratch the parent cannot read.

## Brief template (one per agent, self-contained)

Fill `ASPECT`, `OWN`, `FORBIDDEN`, `VIEWPORT`, `PORT`, `OUTDIR`, `MIN_SHOTS`:

```
Đánh giá UI/UX <APP> như chuyên gia <LENS>.
PHẠM VI DUY NHẤT (không làm phần khác): <OWN>.
KHÔNG đánh giá: <FORBIDDEN>.
Nguồn: app local từ <REPO> bằng dev command cổng <PORT> bind 127.0.0.1; lỗi mới dùng <LIVE_URL>. Ghi URL đã chụp trong báo cáo.
Chụp Playwright, lưu PNG vào <OUT>/<OUTDIR>/, ít nhất <MIN_SHOTS> ảnh.
Viết <OUT>/<OUTDIR>/report.md: chèn ![mô tả](đường_dẫn_tuyệt_đối.png) ngay dưới mỗi nhận xét.
Mỗi vấn đề: ảnh bằng chứng + nguyên tắc LENS bị vi phạm (tên cụ thể) + mức Cao/TB/Thấp + gợi ý sửa đúng 1 dòng.
Chấm điểm tổng /10 cho phạm vi này. Ngôn ngữ: <USER_LANG>.
Không sửa code. Cấm spawn subagent con.
Dừng khi report.md + ảnh tồn tại tại đích; báo đường dẫn + điểm số.
```

## Parent procedure

1. `resource_status` first (RAM-constrained host rule). Ample → spawn; tight → fewer agents or sequential.
2. One `spawn_run(tasks=[...])` batch with N tasks, `model` set explicitly on the call. End turn; do not poll or duplicate.
3. On partial completion, report scores so far and keep waiting for the rest.
4. Verify artifacts on disk (`ls OUT/*/`) before trusting completion claims. A claim without files at the shared path = re-shoot into the shared path (allow it explicitly; a "do not re-shoot" constraint in a copy-only follow-up can trap you when the source is already gone).
5. Consolidate: table of aspect → score/10 → source URL; then per aspect the top Cao issues, each with its best screenshot embedded once. Link the three `report.md` paths. One sentence per finding in the reply; detail lives in the reports.
6. If the user then says "sửa", dispatch one fix agent per report, each in its own git worktree/branch (spawn `cwd` must be under the environment's allowed roots — create worktrees under an allowed root first if the project dir is not one), same model, briefed to fix Cao first, run the project's lint/typecheck/unit tests, push branch, open PR to main, report PR link. Never two agents on one working tree.

## Report format each agent must follow

- Header: score /10, source URL, viewports, scope + exclusions.
- Good points (short, max 3) — keeps the audit honest.
- Numbered issues: screenshot → violated principle (named) → severity → one-line fix.
- No code changes in an audit run. Findings only.
