# 0129 — Playback settings as bottom sheet / anchored popover with labelled groups

- Status: Accepted (2026-12-11)
- Lane: playback surface redesign (PO-DP1..DP10); 0129 was the largest free number on this branch while PR #194 (unmerged) may also claim 0129 — renumber if a collision appears at merge.

## Context

The "Cài đặt phát" panel was an inline expand inside the player column: it duplicated the transport speed chip, had no visible group labels, mixed four hard-coded spacings and four alignments, and could only be closed by re-tapping the toggle.

## Decision

- Same content, two presentations of one temporary surface (not a separate screen): below 1024px it is a bottom sheet anchored to the viewport bottom (backdrop, max-height 90dvh, scrollable, safe-area bottom padding, drag handle); at >=1024px it is a popover anchored above the toggle button (rate-picker precedent), opening upward so it never overflows the bottom of the screen. Resizing across the breakpoint keeps the open state and chosen values (single DOM/state).
- Content is three visible-labelled groups in fixed order, left-aligned on one column: Thứ tự học (Việt trước/Anh trước) → Hẹn giờ tắt (Tắt/5/10/20 phút/Cuối câu này, wraps naturally to a second row on narrow screens, chips never shrink below the 48px touch floor) → Khoảng nói (stepper kept at the 3 stored pauseScale levels, plus the Hiện chữ toggle in the same group). No speed control in the panel — the transport stage-rate chip is the single speed control at the listening screen (ADR 0051).
- "Khoảng nói" shows the level name plus an estimated-second figure computed from the real pause formula for the currently displayed sentence (`pauseMs(english, pauseScale)`), labelled "ước tính" because the pause depends on sentence length; stored `pauseAfterMs`/pause data are unchanged.
- Spacing is rhythm, not dividers: >=24px between groups, 12px within a group (label→chips, chip→chip), all via `--kt-space-*` tokens defined in `brand.ts` (BRAND_SPACE) and generated into brand-tokens.css — no hard-coded px in the panel CSS and no border-top group separators.
- Close paths all converge on the one toggle: backdrop/outside tap, the in-panel "Đóng" button (>=48px), Esc, dragging the sheet handle down past threshold (mobile only), or re-tapping the toggle. Every close resets the same open state and returns focus to the toggle. Choosing a value applies in place and never closes the panel. The toggle is full-width, swaps its label to the collapse wording while open, and carries correct `aria-expanded`. The panel (and toggle) only appear while not playing, as before; while playing, speed/loop/sleep stay on the transport chips.

## Consequences / out of scope

- Transport chips while playing, speed/sleep/pause levels and stored data are unchanged. Micro-sync is untouched.
- The drag handle and popover anchoring are presentation adapters over one shared panel component structure; future surfaces should reuse the sheet-vs-popover split and the four-way close convention.

## Verification

- Targeted e2e (player-mini settings flow) updated to the new locators (`stage-settings`, `stage-settings-panel`, backdrop/close/Esc paths), not deleted.
