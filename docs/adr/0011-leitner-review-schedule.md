# Review uses a fixed Leitner schedule

Each sentence that has been practised gets a review schedule: after a correct answer the next review is 1, then 3, then 7, then 14 days away, and a wrong answer brings it back to 1 day. The review queue holds sentences that are due, plus difficult or low-scoring sentences that have no schedule yet. Marking a sentence difficult clears its schedule, so it comes back at once. We chose fixed Leitner steps over an SM-2 style algorithm because the learner can predict them, they need only two numbers per sentence, and the app has too little answer history to tune per-sentence ease.

## Consequences

- Speaking mode results in normal lesson playback also move the schedule, so practising a lesson counts as review.
- Without speaking mode, the learner grades themselves with "Nhớ" or "Chưa nhớ", and that moves the schedule in the same way.
- The schedule is part of the lesson data, so it is included in backups.
