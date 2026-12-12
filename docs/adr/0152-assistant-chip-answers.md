# 0152 — Assistant chip answers: short, labelled, readable

Status: accepted (audit 2026-12-12, content + chip group)

## Decision

- Sample-question chips and action chips are separate groups, each with a text
  label ("Hỏi mẫu (xem hướng dẫn):" / "Làm ngay:"); colour is never the only
  distinction. The duplicate cloud-voice chips are merged: the sample question
  "Cài giọng đám mây miễn phí" is removed, and the action chip keeps the
  keeps its label "Cài giọng đám mây" under the "Làm ngay:" group.
- Guide answers render their action buttons before the body text, and the
  cloud-voice guide page body is cut to a short intro plus numbered steps
  (wall-of-text removed from `src/lib/guide/pages.json`).
- Assistant chips, notes, bubbles and labels use the `--kt-font-assistant`
  (17px) brand token; the input placeholder uses `--muted` at full opacity.
- On desktop (≥640px) the sheet is narrower/shorter via
  `--kt-size-assistant-panel-width/height` tokens (560px / min(72dvh,640px)),
  still near-full-height, not a small box. Mobile sheet sizing is untouched.

All sizes go through `src/lib/brand.ts` + `scripts/sync-brand.mjs`; no new
hardcoded px/hex in components.
