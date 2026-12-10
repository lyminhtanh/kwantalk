# 0089 — Reassure learners in the fallback-voice notice

Context: PR #133 (ADR 0087) announces a fallback-voice switch once per session with the short text "Đang dùng giọng dự phòng." / "Using a backup voice." A non-tech PO (elderly low-vision phone user) heard an unfamiliar voice, saw the notice flash by, and was startled — unsure whether they had tapped something wrong or needed to restore the old voice. The notice explained the switch but did not reassure.

## Decision

1. **Reassuring wording in the same key**: `notice.cloudVoiceFail` becomes vi "Đang dùng giọng dự phòng. Không sao, vẫn học được — giọng chính sẽ tự quay lại khi dùng được." and en "Using a backup voice. That's OK — keep learning; your main voice returns when it works again." Only the existing text changes — no new i18n key, helper, or mechanism (ADR 0087's byte-saving rationale still applies).
2. **Once-per-session behaviour unchanged**: the PR #133 guard (`fallbackNotifiedRef`) and the toast path are untouched; the longer sentences simply arrive in the same single notice.
3. **Perf budget**: home initial JS budget (ADR 0046) is tight after PRs #133–135, so the perf gate was run after this change; wording was kept as short as the reassurance allows and the budget was raised only if the gate actually failed (see Verification).

## Verification

- e2e (`e2e/my-lessons.spec.ts`, cloud quota-fallback test): the visible-text assertion now expects the reassuring second sentence, pinning ADR 0089's wording.
- lint / typecheck / unit / worker tests pass.
- `npm run perf:budget` after a Pages static build: PASS at 276,591 / 277,632 B gzip — inside the existing ADR 0046 budget, so the budget was NOT raised.

## Out of scope

Holding the notice open longer, adding a dismiss/action to the toast, or changing when a fallback is announced.
