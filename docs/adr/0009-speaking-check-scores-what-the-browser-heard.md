# Speaking check scores what the browser heard, not pronunciation

An optional speaking mode listens with the microphone during the pause after each Vietnamese prompt and compares what `SpeechRecognition` heard with the English sentence. The score is the share of target words found in order, and it only says whether the machine understood the learner. It is not a pronunciation grade, and the app words the results that way ("Máy nghe được", never "phát âm chuẩn"). We chose this because the browser exposes text and no phoneme or accent data, and a paid pronunciation-assessment service would break the free, no-account design. The mode is off by default, works only where `SpeechRecognition` exists, and prefers on-device recognition like ADR 0006.

## Consequences

- Each sentence keeps `{attempts, best, last}`, so it appears in backups. No audio of the learner is stored.
- The pause becomes a listening window that ends early once a result arrives, so the lesson can run faster than before when the mode is on.
- Results depend on the recognizer. A learner with a strong accent may be scored low by a model that is not trained for them. The app never marks a sentence difficult by itself.
