# ADR 0047 — Home onboarding: sample-done CTA and play-immediately recent lessons

Status: accepted (2026-12-09, PR on feat/home-onboarding-cta)

## Context

PO review Bảng 1 (quyết định 3–4, `origin/main` d8dbedb): the sample card
(`src/app/page.tsx`) disappears once the sample is completed and the learner
has no own lesson, falling back to a passive "Chưa có bài riêng" empty state —
the highest-intent moment has no prominent next step. Also, tapping a recent
own lesson on Home only opened the player without playing, unlike the sample
card's one-tap play (`startSample`).

## Decision

- When the sample is completed and there are no own lessons yet, Home shows a
  single prominent CTA card ("Bạn đã học xong bài mẫu" + primary button
  "Tạo bài đầu tiên của bạn", ≥52px via `--kt-touch-primary` / BRAND_SIZE)
  linking to the existing `/import` flow, replacing the passive empty state.
- The shorter path was chosen over "convert the sample into my lesson":
  conversion would need copy/flag/sync semantics for a synthetic seed lesson;
  `/import` already creates a real own lesson. The sample seed itself is
  unchanged (one-tap play preserved).
- Recent-lesson cards on Home now play immediately (same
  `openLesson` + `playLesson` as `startSample`) via the card's play button;
  a separate "Chi tiết ›" link to the library keeps the open-details path.
- All new styling uses existing design tokens (`--kt-touch-primary`,
  `--kt-touch-min`, `--kt-font-body`, `--kt-font-caption`); no new hex/px.

## Consequences

- New i18n keys (`home.createYours`, `home.sampleDoneTitle/Sub`,
  `home.recentPlayAria`, `home.recentDetails`) in VI + EN.
- E2E `e2e/home-onboarding.spec.ts` covers the CTA (incl. ≥52px height and
  navigation to `/import`), play-immediately on a recent lesson with the
  details link kept, and 390px no-overflow.
