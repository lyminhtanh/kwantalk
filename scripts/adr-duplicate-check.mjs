// ADR duplicate guard (ADR 0105).
//
// docs/adr already contains duplicate NNNN- prefixes that shipped before this
// guard existed. Renaming already-merged ADR files would break the many
// "ADR NNNN" references in code, PRs and other ADRs, so those files are NOT
// renamed. Instead BASELINE below freezes the exact pre-existing duplicate
// filenames, and this check only fails on NEW duplicates:
//   - a brand-new number reused by two or more files, or
//   - any extra file added under a baselined duplicate number.
// Unique numbers (including the next free one) are unaffected. Future ADRs
// must take the next unused number; never add a file to a baselined number.

export const BASELINE_DUPLICATE_FILES = {
  "0169": [
    "0169-offline-voice-via-worker-edge-tts.md",
    "0169-system-feed-audio-playback.md"
  ],
  "0021": [
    "0021-lessons-in-indexeddb.md",
    "0021-one-worker-every-platform-setup.md"
  ],
  "0023": [
    "0023-google-drive-sync-as-a-second-backend.md",
    "0023-refine-recorded-transcripts-with-gemma-or-not-at-all.md"
  ],
  "0025": [
    "0025-kwantalk-brand-and-one-token-source.md",
    "0025-review-schedule-from-self-grades.md"
  ],
  "0042": [
    "0042-drive-trigger-policy-and-lesson-duplicate-export.md",
    "0042-pomodoro-as-a-second-feature-package.md"
  ],
  "0043": [
    "0043-accessibility-p0-tokens-primaryink-linestrong-focus-ring.md",
    "0043-dialog-focus-and-roving-radiogroups.md",
    "0043-service-worker-and-manifest-follow-the-deploy-subpath.md"
  ],
  "0045": [
    "0045-elder-touch-and-text-tokens.md",
    "0045-miniplayer-resume-phase-and-chunked-long-speech.md"
  ],
  "0046": [
    "0046-drive-token-hardening-no-email-beside-token-expiry-enforced.md",
    "0046-home-initial-js-perf-gate.md",
    "0046-release-on-version-tag.md"
  ],
  "0047": [
    "0047-accessibility-p2-reduced-motion-switches-and-color-only-status.md",
    "0047-first-impression-skeletons.md",
    "0047-home-sample-done-cta-and-recent-play-immediately.md",
    "0047-light-primary-contrast-and-library-hover.md",
    "0047-pages-artifact-per-run-attempt.md"
  ],
  "0048": [
    "0048-import-beginner-path-advanced-behind-toggle.md",
    "0048-mic-failure-falls-back-to-self-grading-for-that-sentence.md",
    "0048-schedule-tab-always-visible-reminders-toggle.md",
    "0048-speak-countdown-seconds-and-hold-hint.md"
  ],
  "0049": [
    "0049-cta-grouping-menu-miniplayer-sync-label.md",
    "0049-difficult-sentences-explained-at-the-moment-they-are-marked.md",
    "0049-schedule-opens-narrowed-to-today.md",
    "0049-sentence-seek-and-one-primary-end-action.md"
  ],
  "0050": [
    "0050-library-card-tap-to-play-rename-behind-menu.md",
    "0050-player-transport-and-media-mini.md"
  ],
  "0051": [
    "0051-library-render-capped-batches-and-cheap-filters.md",
    "0051-practice-progress-bar-and-skip-sentence.md",
    "0051-schedule-readable-times-and-destination-labels.md",
    "0051-settings-plain-notes.md",
    "0051-stage-speed-chip-and-reveal-transport.md"
  ],
  "0052": [
    "0052-home-continue-cta.md",
    "0052-replay-current-sentence-one-touch.md",
    "0052-schedule-simple-top-today-line.md",
    "0052-speed-chip-plain-word-label.md"
  ],
  "0053": [
    "0053-danger-group-far-apart-large-delete-confirm.md",
    "0053-guide-opening-slim.md",
    "0053-mini-player-close-button.md"
  ],
  "0054": [
    "0054-auto-loop-current-sentence-stage-toggle.md",
    "0054-library-filter-pills-carry-facet-counts.md",
    "0054-schedule-tab-badge-due-count.md"
  ],
  "0055": [
    "0055-home-continue-progress-bar.md",
    "0055-paste-copied-subtitles-no-link-fetch.md",
    "0055-settings-plain-words-no-jargon.md"
  ],
  "0056": [
    "0056-import-source-tabs-peer-main-path.md",
    "0056-player-hold-hint-and-mic-failure-self-grade-words.md",
    "0056-practice-done-contextual-cta.md"
  ],
  "0057": [
    "0057-labelled-loop-toggle-stage-and-mini.md",
    "0057-practice-countdown-seconds.md",
    "0057-schedule-badge-unit-and-dots-legend.md"
  ],
  "0058": [
    "0058-guide-voice-input-mic.md",
    "0058-import-paste-hint-above-textarea.md",
    "0058-practice-done-secondary-destination-and-ok-wording.md"
  ],
  "0059": [
    "0059-schedule-ladder-only-in-open-sentence.md",
    "0059-stage-speed-picker-hold-to-pick-mini-cycles.md"
  ],
  "0061": [
    "0061-full-loop-wording-named-mini-speed-early-hold-hint.md",
    "0061-home-today-due-cta-same-duecount.md"
  ],
  "0062": [
    "0062-player-sleep-preset-chip-on-stage.md",
    "0062-practice-schedule-hint-matches-review-ladder.md"
  ],
  "0063": [
    "0063-home-priority-order.md",
    "0063-mini-speed-picker-hold-to-pick-tap-cycles.md",
    "0063-settings-deep-tier-plain-words.md"
  ],
  "0064": [
    "0064-debounced-store-writes-shared-idb-connection.md",
    "0064-small-labels-difficult-count-unit-mini-hold-hint.md"
  ],
  "0065": [
    "0065-library-filter-pills-carry-unit.md",
    "0065-mini-sleep-chip.md"
  ],
  "0066": [
    "0066-last-listened-home-selection.md",
    "0066-playback-fail-neutral-notice.md",
    "0066-schedule-history-render-cap.md",
    "0066-source-filter-pills-carry-unit.md"
  ],
  "0067": [
    "0067-due-wording-includes-overdue-subline.md",
    "0067-speed-chip-tap-opens-picker.md"
  ],
  "0068": [
    "0068-recording-review-ticks.md",
    "0068-schedule-upcoming-render-cap.md",
    "0068-vault-pills-carry-count.md"
  ],
  "0070": [
    "0070-recording-indicator-live-pieces-numbered.md",
    "0070-settings-search-filters-visible-rows.md",
    "0070-speed-chip-tap-only-no-hold-gesture.md"
  ],
  "0071": [
    "0071-practice-close-and-guide-send-visible-labels.md",
    "0071-settings-search-reset-button.md"
  ],
  "0072": [
    "0072-fixed-bars-clear-wrapped-mini.md",
    "0072-play-buttons-visible-play-word.md",
    "0072-recognition-errors-plain-next-step.md"
  ],
  "0073": [
    "0073-shared-svg-icon-set-transport.md",
    "0073-viewport-geometry-projects.md"
  ],
  "0074": [
    "0074-hold-hint-pointer-aware-wording.md",
    "0074-ladder-rungs-show-concrete-dates.md",
    "0074-original-audio-first.md"
  ],
  "0076": [
    "0076-library-icons-shared-set-trash-delete.md",
    "0076-pomodoro-chip-says-focus.md"
  ],
  "0078": [
    "0078-mini-rate-hint-dismiss-on-tap-open.md",
    "0078-recent-changes-popup.md"
  ],
  "0079": [
    "0079-difficult-filter-pill-counts-lessons.md",
    "0079-recent-changes-grouped.md",
    "0079-schedule-remember-expanded.md"
  ],
  "0080": [
    "0080-home-continue-reopens-completed.md",
    "0080-settings-footer-recent-changes-label.md"
  ],
  "0081": [
    "0081-home-continue-done-note.md",
    "0081-library-downloaded-badge.md",
    "0081-recent-changes-popup-scroll.md"
  ],
  "0084": [
    "0084-no-pimsleur-on-public-surfaces.md",
    "0084-offline-badge-grade-hint.md"
  ],
  "0085": [
    "0085-browser-tts-voices-watchdog-fallback.md",
    "0085-library-downloaded-filter.md"
  ],
  "0086": [
    "0086-library-filter-notice.md",
    "0086-self-grade-tap-button.md"
  ],
  "0087": [
    "0087-browser-voices-wait-once-per-session.md",
    "0087-fallback-voice-notice.md"
  ],
  "0089": [
    "0089-fallback-notice-reassurance.md",
    "0089-library-filter-notice-names.md",
    "0089-mini-prev-next-sentence-buttons.md"
  ],
  "0090": [
    "0090-menu-download-mirrors-card-button.md",
    "0090-practice-session-size-choice.md",
    "0090-quota-reset-local-time.md"
  ],
  "0091": [
    "0091-settings-review-sub-reflects-session-size.md",
    "0091-sync-quota-local-day.md"
  ],
  "0092": [
    "0092-chrome-extension-research-only.md",
    "0092-plain-review-round-wording.md",
    "0092-remaining-due-wording.md"
  ],
  "0093": [
    "0093-home-difficult-hint-overlap.md",
    "0093-po-end-user-mot-luong.md"
  ],
  "0095": [
    "0095-home-review-now-plays-directly.md",
    "0095-practice-ready-button.md",
    "0095-recording-stops-playback-after-capture.md"
  ],
  "0096": [
    "0096-guide-fab-visible-label.md",
    "0096-import-valid-hint-plain-wording.md",
    "0096-library-one-add-button.md"
  ],
  "0097": [
    "0097-practice-mic-self-grade-override.md",
    "0097-readme-real-screenshots.md"
  ],
  "0100": [
    "0100-ended-practice-not-ok-sentences.md",
    "0100-fix-s28-catalog-to-match-tabbar.md",
    "0100-home-completed-lesson-listen-again-label.md"
  ]
};

export function parseAdrNumber(fileName) {
  const match = /^(\d{4})-/.exec(fileName);
  return match ? match[1] : null;
}

/** Returns the offending filenames: files forming a duplicate number that are
 * not part of the frozen baseline. Empty array means the set is clean. */
export function findNewDuplicateAdrFiles(fileNames) {
  const byNumber = new Map();
  for (const name of fileNames) {
    const num = parseAdrNumber(name);
    if (!num) continue;
    byNumber.set(num, [...(byNumber.get(num) ?? []), name]);
  }
  const offenders = [];
  for (const [num, names] of [...byNumber].sort()) {
    if (names.length < 2) continue;
    const allowed = new Set(BASELINE_DUPLICATE_FILES[num] ?? []);
    for (const name of names) if (!allowed.has(name)) offenders.push(name);
  }
  return offenders;
}

// CLI: node scripts/adr-duplicate-check.mjs [adrDir]  (exit 1 on new duplicates)
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dir = process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "docs", "adr");
  const offenders = findNewDuplicateAdrFiles(await readdir(dir));
  if (offenders.length) {
    console.error(`New duplicate ADR number(s) — ADR numbers must be unique for new files (see ADR 0105):\n${offenders.join("\n")}`);
    process.exit(1);
  }
  console.log("ADR duplicate check passed (only pre-existing baseline duplicates present).");
}
