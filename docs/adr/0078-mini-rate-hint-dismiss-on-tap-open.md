# 0078 — Mini speed hint dismisses on first tap-open

Amends: ADR 0064 (session hold hint on mini speed), ADR 0070 (tap only, no hold gesture)

Context: the mini-player shows a session-only hint ("chạm để chọn tốc độ" /
"tap to choose speed") beside the speed chip. ADR 0070 removed the hold
gesture that originally dismissed it, so the dismissal point must be the tap
that now opens the picker.

Decision: `miniRateHintSeen` is set true in the mini speed chip's click
handler — the same tap that opens the picker — so the hint hides on the first
tap-open itself, before any pick is made. It stays session-only in-memory
state in `MiniPlayer`: no storage, so it shows again next session until the
picker is opened once. The full stage has no equivalent hint, so nothing
changes there.

Verified by `e2e/player-mini.spec.ts`: hint visible before the first tap,
gone immediately after the tap opens the picker.
