# 0049 — Group the Library card menu, slim the mini player, label sync state

## Context

PO audit (source report, §2.1/2.2/2.5, conclusions 1/2/4/5): the Library card
overflow menu listed up to 11 flat items with no grouping; danger actions sat
directly under Export; "Reset progress" had no confirm/undo; the mini player
carried unlabeled `−`/`+` pause chips and a rate-cycle chip; the Drive sync
cloud icon encoded five states in `aria-label` only.

## Decision

1. **Library `⋯` menu is grouped** with visible headings and dividers:
   Học & Nghe (open player, listen/stop original, prefetch voice),
   Sửa & Tổ chức (edit, duplicate, reset progress), Chia sẻ (export),
   then a divider-separated Nguy hiểm group (delete audio, delete lesson).
   Danger actions keep their existing `window.confirm`.
2. **Export is one menu entry** ("Xuất bài…") that expands an inline format
   sheet with the two existing choices (JSON / ZIP with recording). No export
   behaviour changes.
3. **Reset progress asks for confirmation** (`card.resetConfirm`) before it
   zeroes `currentIndex`/`completed`.
4. **Duplicate tag entry removed from the menu.** The menu no longer carries
   "Quản lý nhãn": the on-card `+ Nhãn` button (and removing an existing tag
   chip) is the single tag entry point and already supports adding/removing
   tags, so no capability is lost. "Sửa" stays in the menu because there is no
   on-card edit button — the menu is its only entry point.
5. **Mini player keeps only open/prev/next/play-pause** (4 controls). Rate and
   pause-step moved entirely to the player stage's existing "Cài đặt phát"
   sheet, which already hosts pause presets and the rate cycle. All remaining
   mini controls meet the 48px touch token (`--kt-touch-min`).
6. **Sync cloud shows a visible short label + status dot** alongside the icon:
   Đã đồng bộ / Chờ đồng bộ / Lỗi đồng bộ / Đang đồng bộ / Mất mạng, with the
   dot colour mapped from the same state. The full `aria-label` is unchanged.

All new sizes/fonts go through the brand tokens (`--kt-touch-min`,
`--kt-font-meta`, `--kt-font-caption`, `--kt-radius-card`); no new hardcoded
hex or px values.

## Consequences

Top-level visible menu items drop from up to 11 to at most 9 (3 + 3 + 1 +
up to 2 danger), and the two format choices are one tap deeper. Users who
changed rate/pause from the mini player now open the player sheet instead.
