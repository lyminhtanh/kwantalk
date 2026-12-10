import assert from "node:assert/strict";
import test from "node:test";
import { cleanChangeTitle, parseGitLog, parseRecentChangesJson } from "./recent-changes.ts";

// ADR 0077: recent changes come from `git log` at build time; merges are
// dropped, conventional prefixes / PR numbers cleaned, max 20 entries.
const SEP = "\u001f";
const line = (sha, date, title) => [sha, date, title].join(SEP);

test("parseGitLog parses sha/date/title, drops merges, cleans titles", () => {
  const log = [
    line("abc1234", "2026-12-10", "feat(settings): version line at foot of Settings (ADR 0076) (#112)"),
    line("def5678", "2026-12-10", "Merge pull request #108 from x/feat/icon"),
    line("9999999", "2026-12-09", "fix: floatbar zoom on narrow screens"),
    line("8888888", "2026-12-09", "docs(adr): record dock decision"),
    line("7777777", "2026-12-08", "plain subject line"),
    "",
  ].join("\n");
  assert.deepEqual(parseGitLog(log), [
    { sha: "abc1234", date: "2026-12-10", title: "version line at foot of Settings (ADR 0076)" },
    { sha: "9999999", date: "2026-12-09", title: "floatbar zoom on narrow screens" },
    { sha: "8888888", date: "2026-12-09", title: "record dock decision" },
    { sha: "7777777", date: "2026-12-08", title: "plain subject line" },
  ]);
});

test("parseGitLog caps at 20 entries", () => {
  const log = Array.from({ length: 25 }, (_, i) => line(`sha${i}`, "2026-12-10", `feat: change ${i}`)).join("\n");
  const parsed = parseGitLog(log);
  assert.equal(parsed.length, 20);
  assert.equal(parsed[19].title, "change 19");
  assert.equal(parseGitLog("").length, 0);
});

test("cleanChangeTitle strips prefix/scoped/breaking and PR suffix only", () => {
  assert.equal(cleanChangeTitle("feat(ui)!: darker modal"), "darker modal");
  assert.equal(cleanChangeTitle("Chore: bump deps (#42)"), "bump deps");
  assert.equal(cleanChangeTitle("keep: this colon"), "keep: this colon");
});

test("parseRecentChangesJson tolerates missing/malformed input and caps at 20", () => {
  assert.deepEqual(parseRecentChangesJson(undefined), []);
  assert.deepEqual(parseRecentChangesJson(""), []);
  assert.deepEqual(parseRecentChangesJson("not json"), []);
  assert.deepEqual(parseRecentChangesJson('{"sha":"x"}'), []);
  const many = JSON.stringify(Array.from({ length: 25 }, (_, i) => ({ sha: `s${i}`, date: "2026-12-10", title: `t${i}` })));
  assert.equal(parseRecentChangesJson(many).length, 20);
  assert.deepEqual(parseRecentChangesJson('[{"sha":"a","date":"2026-01-01","title":"Task"},{"bad":1},{"sha":"b","date":"2026-01-02","title":"  "}]'),
    [{ sha: "a", date: "2026-01-01", title: "Task" }]);
});
