# ADR 0169 — Settings desktop audit fixes (2026-12-15)

Audit `A-desktop` (11 findings) against `/settings` at desktop width.

Decisions:
- Settings column widens to the `--kt-content-wide` token (960px) at ≥1024px via `.shell:has(.settings-search)`; no other page changes width.
- A section TOC (`settings-toc`, anchor links to the four section heads) sits under the existing settings search; sticky at ≥1200px. The pre-existing search box already covered the find-in-page half of finding 2.
- Desktop bottom navigation (finding 3) was already replaced by the ADR 0113 top header bar at ≥1024px on main; the audit server predated it. No nav change here.
- Secondary text contrast: `--muted` opacity raised in brand tokens (light 0.62→0.74, dark 0.68→0.76) so caption text meets 4.5:1; regenerated via sync-brand.
- Voice rows: source badge on both languages; select width fixed to `--kt-voice-select-width` so preview buttons align.
- Backup checkboxes: whole label is the hit target (≥48px row), box sized by `--kt-icon-md`.
- Disabled export/clear-voice buttons keep full-opacity labels inside settings cards and gain explanatory text ("No lessons to export yet" / "Voice storage is empty").
- Sync and Cloudflare rows render in the not-connected state (disabled toggle / expandable form) instead of returning null.
- About/Terms rows are whole-row links with destination-specific labels and a chevron.
- Voice/local-storage limit notes moved into the Learning and Data cards they describe.
- Section-head glyphs (♪ ◐ ☁ ⚠, aria-hidden) give each group a leading icon.

All sizes/colors go through brand tokens (`--kt-content-wide`, `--kt-voice-select-width`, existing touch/icon tokens); no logic outside Settings rendering changed.
