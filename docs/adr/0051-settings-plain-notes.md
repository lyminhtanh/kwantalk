# ADR 0051: Settings limit notes rewritten as short plain sentences

Status: Accepted (2026-12-09)

## Context

The end-user PO walkthrough (third session) found the small-print notes at the
end of Settings hard to read: single long sentences combined browser speech
support, Translator API availability, HTTPS/localhost requirements, screen-lock
behaviour, and local-only storage. Point 5 of that report asks to split the
note into short sentences, one idea each.

## Decision

- Rewrite the two note blocks at the end of Settings as separate short
  sentences (VI + EN), one idea per sentence, one sentence per line.
- Split the long `settings.limitsNote` string into `limitsNote1`–`limitsNote4`
  keys and `settings.localNote` into `localNote1`/`localNote2`; render each as
  its own paragraph inside the existing `.limits-note` container.
- Keep typography on the existing design tokens: `--kt-font-caption`,
  `--muted`, line-height 1.5. No size below the current caption token.
- The optional unsupported-speech notice (`notice.speechUnsupported`) keeps
  rendering as its own line when speech is unavailable.

## Non-goals / unchanged behaviour

This is a wording and presentation change only. No setting, default, storage,
sync, voice, translation behaviour, or i18n fallback logic changes. The same
facts are stated: speech needs a browser with read-aloud, automatic translation
is browser-dependent and needs HTTPS/localhost, locking the screen usually
stops the voice, and lessons/progress live only in this browser unless a backup
is exported.

## Consequences

Notes are scannable line by line for low-literacy / anxious users. Future edits
keep one fact per sentence; a new limitation adds a new numbered key rather
than lengthening an existing sentence.
