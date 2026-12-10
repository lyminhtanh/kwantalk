# 0079 — Recent changes popup: grouped by change kind, diagnostics collapsed

Context: ADR 0078 popup listed up to 20 raw commit summaries newest-first. Non-technical (Vietnamese) users could not scan English commit subjects, and the `Build:`/`Commit:`/`Mode:` lines at the popup foot read as errors (PO sessions 2026-12-10).

## Decision

1. **Groups:** entries are classified by conventional-commit type and shown under a localised group heading, in fixed order with empty groups omitted: `feat` → “Tính năng mới” / “New features”; `fix` → “Sửa lỗi” / “Bug fixes”; `perf`, `refactor`, `style`, `test`, `docs` → “Cải tiến” / “Improvements”; any other kept type (e.g. `chore`) → “Khác” / “Other”. Group names only — items still show the original summary text after the prefix (ADR 0078 rule 3, no machine translation).
2. **Cap/order:** still at most 20 entries in total (parser limit, scanning 60 commits), newest-first preserved inside each group. Non-conventional subjects and credential-mentioning subjects remain dropped.
3. **Diagnostics:** the three `Build:`/`Commit:`/`Mode:` lines are removed from the popup (chosen over a condensed one-liner as the smaller, calmer change). The popup foot keeps one small line — the same `KwanTalk · v… · date` version line shown above the popup — plus the existing “Reload page” text button, which stays useful when the app is stuck. The i18n keys for the removed lines are deleted.
4. **Labels:** `settings.recentChangesGroupNew/Fix/Improvement/Other` added in both `vi` and `en`; group `data-testid`s are `recent-changes-group-<group>`.

## Out of scope

Translating commit summaries, hand-written changelog (ADR 0078), auto-opening the popup after an update.
