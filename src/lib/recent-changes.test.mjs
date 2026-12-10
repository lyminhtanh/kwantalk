import assert from "node:assert/strict";
import test from "node:test";
import { parseRecentChanges, summarizeSubject } from "../../scripts/recent-changes.mjs";

const rec = (date, subject) => `${date}\x1f${subject}\x1e`;

test("recent changes: strips conventional prefix, PR number and ADR ref", () => {
  assert.equal(summarizeSubject("feat(settings): version line at foot of Settings (ADR 0076)"), "version line at foot of Settings");
  assert.equal(summarizeSubject("fix(player): play original clips first (#107)"), "play original clips first");
  assert.equal(summarizeSubject("perf(home): faster initial load"), "faster initial load");
});

test("recent changes: keeps only feat/fix/perf, max 20, truncates long summaries", () => {
  let raw = rec("2026-12-09T00:00:00+07:00", "chore(ci): bump deps");
  raw += rec("2026-12-08T00:00:00+07:00", "test(thing): add tests");
  raw += rec("2026-12-07T00:00:00+07:00", "wip: scratch");
  for (let i = 0; i < 25; i++) raw += rec("2026-12-01T00:00:00+07:00", `feat(x${i}): change number ${i} with a fairly long description to truncate beyond one hundred characters limit here`);
  const out = parseRecentChanges(raw);
  assert.equal(out.length, 20);
  assert.ok(out.every((c) => c.summary.length <= 100));
  assert.equal(parseRecentChanges("").length, 0);
  assert.equal(parseRecentChanges(rec("bad-date", "feat(x): y")).length, 0);
});
