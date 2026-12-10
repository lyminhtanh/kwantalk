# A wrong grade steps back at most two intervals, not to zero

ADR 0025 set the rule: "Chưa ổn" resets the schedule to 10 minutes (step 0) from any step. That punishes a single slip at the top of the ladder as harshly as a first miss — a sentence at 25 days falls all the way back to 10 minutes, and one correct answer only climbs back to 1 hour. Review-B (PO) flagged this: a momentary lapse should cost progress, but not wipe it.

## Decision

- "Chưa ổn" (wrong) now computes `step = max(0, step - 2)` — at most two intervals back, floored at step 0 (10 minutes). Step 5 wrong -> step 3 (1 day); step 1 wrong -> step 0; step 0 wrong -> step 0; no previous review -> step 0.
- "Ổn" (correct) is unchanged: `step = min(step + 1, 5)`, capped at 25 days.
- The practice grade hint no longer promises "10 minutes again" for every wrong grade; it says the review steps back two levels and recurs sooner.

## Consequences

- Existing stored `review.step` values keep their meaning; only the next wrong grade recomputes the due date, now two steps nearer instead of at 10 minutes.
- A sentence repeatedly graded wrong still reaches step 0 within three wrong grades from the top, so genuinely forgotten material is not stranded far in the future.
- ADR 0025's reset sentence is amended in place to point here.
