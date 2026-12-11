# 0128 — Desktop header clearance: titles, nav/topbar overlap, import primary action

- Status: Accepted (2026-12-11)
- Lane: desktop audit follow-up at 1440x900 (kwantalk.pages.dev)

## Context

The desktop audit found three defects sharing one header band (ADR 0113 moved
the nav to a fixed top bar at >=1024px and pinned `.topbar` into the same band):

1. Every page title (e.g. "Thư viện") was clipped by the header. Root cause:
   a later `@media (min-width:720px) .shell{padding-top:40px}` rule (bottom of
   globals.css) beat the earlier >=1024px padding-top, so content started
   under the ~65px header.
2. The "Cài đặt" nav item was painted over by the "+ Thêm bài" button. Root
   cause: base `.tab` is `flex:1 1 0`, so at desktop the last tab stretched
   across the right side under the fixed `.topbar` (z-index 31).
3. On the Thêm bài (import) page the only prominent button read "Nghe thử",
   which looks like the create/save action; the actual save lives in the
   bottom save bar. The step-1 button only splits sentences and previews.

## Decision

- Cap the 720px shell rule to `720px <= width < 1024px`, and express the
  desktop shell offset via the nav-height token:
  `--kt-nav-height + --kt-touch-min/2`, with matching
  `html { scroll-padding-top }` so anchored scrolling also clears the bar.
  No hardcoded pixels beyond token arithmetic (design-token rule).
- Desktop tabs become `flex: none` (content-sized) so they stop before the
  topbar zone instead of stretching under it. Single DOM instance of tabs
  and topbar is unchanged (ADR 0113 invariant kept).
- Import page step-1 submit is relabelled "Tách câu & xem trước" /
  "Split into sentences & preview" (new `import.parse` i18n keys, `data-testid=
  import-parse-btn`) with a hint naming step 2 ("Lưu bài học" in the save
  bar). Per-sentence "Nghe thử" buttons are unchanged. The save bar and
  toasts get desktop bottom offsets (the mobile offset reserves room for a
  bottom nav that does not exist at >=1024px).
- Mobile (<1024px) layout is unchanged.

## Verification

`e2e/viewport-geometry.spec.ts` desktop project (1440x900): title rect top
>= header rect bottom on /my-lessons; no `.tab` rect overlaps the `.topbar`
rect; import step-1 button text is not "Nghe thử" and its hint mentions
"Lưu bài học". Existing import/my-lessons e2e selectors move from the
"Nghe thử" accessible name to `import-parse-btn`.

## Consequences

- Header height has one token source (`--kt-nav-height`); future header
  changes must keep shell padding/scroll-padding derived from it.
- At exactly 1024px the content-sized tabs plus brand still fit left of the
  topbar; if more tabs are added, revisit with a rect assertion at 1024px.
