import assert from "node:assert/strict";
import test from "node:test";
import { classifySubject, groupRecentChanges, parseRecentChanges, summarizeSubject } from "../../scripts/recent-changes.mjs";

const rec = (date, subject) => `${date}\x1f${subject}\x1e`;

test("recent changes: strips conventional prefix, PR number and ADR ref", () => {
  assert.equal(summarizeSubject("feat(settings): version line at foot of Settings (ADR 0076)"), "version line at foot of Settings");
  assert.equal(summarizeSubject("fix(player): play original clips first (#107)"), "play original clips first");
  assert.equal(summarizeSubject("perf(home): faster initial load"), "faster initial load");
});

test("recent changes: keeps conventional types, max 20 total, truncates long summaries", () => {
  let raw = rec("2026-12-09T00:00:00+07:00", "chore(ci): bump deps");
  raw += rec("2026-12-08T00:00:00+07:00", "test(thing): add tests");
  raw += rec("2026-12-07T00:00:00+07:00", "wip: scratch");
  raw += rec("2026-12-06T00:00:00+07:00", "feat(x): fix login token handling");
  for (let i = 0; i < 25; i++) raw += rec("2026-12-01T00:00:00+07:00", `feat(x${i}): change number ${i} with a fairly long description to truncate beyond one hundred characters limit here`);
  const out = parseRecentChanges(raw);
  assert.equal(out.length, 20);
  assert.ok(out.every((c) => c.summary.length <= 100));
  assert.equal(out[0].group, "other");
  assert.equal(out[1].group, "improvement");
  assert.ok(!out.some((c) => c.summary === "scratch" || c.summary.includes("token")));
  assert.equal(parseRecentChanges("").length, 0);
  assert.equal(parseRecentChanges(rec("bad-date", "feat(x): y")).length, 0);
});

test("recent changes: classifies by type, groups in fixed order keeping newest-first inside group", () => {
  assert.deepEqual(classifySubject("feat(a): x"), { type: "feat", group: "new" });
  assert.deepEqual(classifySubject("fix(a)!: x"), { type: "fix", group: "fix" });
  for (const t of ["perf", "refactor", "style", "test", "docs"]) assert.equal(classifySubject(`${t}(a): x`).group, "improvement", t);
  assert.equal(classifySubject("chore(a): x").group, "other");
  assert.equal(classifySubject("random subject"), null);
  const raw = [
    rec("2026-12-03T00:00:00+07:00", "fix(a): newer fix"),
    rec("2026-12-02T00:00:00+07:00", "feat(a): a feature"),
    rec("2026-12-01T00:00:00+07:00", "docs(a): document it"),
    rec("2026-11-30T00:00:00+07:00", "fix(a): older fix"),
    rec("2026-11-29T00:00:00+07:00", "chore(a): tidy"),
  ].join("");
  const groups = groupRecentChanges(parseRecentChanges(raw));
  assert.deepEqual(groups.map((g) => g.group), ["new", "fix", "improvement", "other"]);
  assert.deepEqual(groups[1].items.map((c) => c.summary), ["newer fix", "older fix"]);
  assert.equal(groups.reduce((n, g) => n + g.items.length, 0), 5);
});
