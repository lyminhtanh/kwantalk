# 0067 — Speed chip: tap opens the picker (no blind cycle)

Status: accepted (2026-12-10)

Supersedes: the tap-cycle parts of ADR 0059 (stage), ADR 0063 (mini),
ADR 0061/0064 (mini naming/hint). Pickers, labels and mechanisms unchanged.

Context: Two end-user walks (non-tech older learner; cross-platform
YouTube/Spotify-habituated user) both flagged point 3: on stage and mini,
tapping the speed chip blindly cycles 0.75 → 1 → 1.25, and picking a known
level directly required holding ≈500ms — a gesture first-time users do not
guess, and one a slow hand often releases early, mistaking it for a broken app.

Decision:

- Tap on the stage speed chip (`stage-rate`) or the mini speed chip
  (`mini-rate`) now opens the existing 3-level picker directly
  (Chậm / Vừa / Nhanh with × values); tapping the chip again toggles it
  closed. Choosing a level applies immediately via `setRate` and closes;
  Esc or tapping outside closes without changing the rate (unchanged).
- Holding ≈500ms still opens the picker on both surfaces (ADR 0059/0063
  idiom kept); a hold never also cycles/toggles on release.
- The stage settings-sheet rate chip likewise opens the stage picker
  instead of cycling.
- The mini session hint now reads “chạm để chọn tốc độ” / “tap to choose
  speed” (`player.rateHoldHint`) and still hides after the picker first opens.
- Trade-off (explicit): the blind tap-cycle shortcut is removed to gain
  predictability — tap = see the three levels and pick. Users who knew the
  cycle order lose nothing functionally: one tap on the chip plus one tap on
  the next level's option reaches the same rate; the order is simply visible
  instead of memorised.
- Missing-`speechSynthesis` notice gains a next step
  (`notice.speechUnsupportedNext`, vi+en) appended at both call sites
  (`playPairs` in providers, settings limits note): open the lesson in
  another browser with speech, or check Settings → the voice picker at the
  top of Settings (the real `VoicePicker` rows: browser voices from the
  browser engine, which is empty when `speechSynthesis` is absent, plus
  cloud voices when cloud voice is enabled). No new hard-coded colour/size:
  picker styling stays on the existing design-token classes.

Consequences: `player-mini.spec.ts` now asserts tap-opens-picker (and that
opening alone does not change the rate) on stage and mini, keeps
hold-open/direct-pick/Esc/outside coverage and 390px geometry;
`prompt-text.spec.ts` opens the stage picker with a plain tap. my-lessons
has no speed locator to update (verified by grep).
