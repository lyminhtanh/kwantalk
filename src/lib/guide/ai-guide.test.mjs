import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_ANSWER_CHARS, passagesForModel, validateGuideAnswer } from "./ai-guide-core.ts";

const SENT = ["backup#0", "backup#1"];

test("a good answer names passages that were sent and keeps its text", () => {
  assert.deepEqual(validateGuideAnswer({ answer: "  Bấm Xuất bài.  ", used: ["backup#1", "backup#1"] }, SENT), { answer: "Bấm Xuất bài.", used: ["backup#1"] });
});

test("anything that is not grounded or well formed is dropped, so the cards stand alone", () => {
  const bad = [
    null, "text", [], {},
    { answer: "Ok", used: [] },
    { answer: "Ok", used: ["other#0"] },
    { answer: "Ok", used: ["backup#0", "other#0"] },
    { answer: "Ok", used: [3] },
    { answer: "Ok", used: "backup#0" },
    { answer: "", used: ["backup#0"] },
    { answer: "   ", used: ["backup#0"] },
    { answer: 5, used: ["backup#0"] },
    { answer: "x".repeat(MAX_ANSWER_CHARS + 1), used: ["backup#0"] },
  ];
  for (const raw of bad) assert.equal(validateGuideAnswer(raw, SENT), null, JSON.stringify(raw)?.slice(0, 60));
});

test("control characters are turned into spaces, and at most 3 passages are sent, cut to size", () => {
  assert.equal(validateGuideAnswer({ answer: "a\u0000b\nc", used: ["backup#0"] }, SENT)?.answer, "a b c");
  const many = Array.from({ length: 5 }, (_, i) => ({ id: `p#${i}`, title: "t".repeat(200), text: "x".repeat(2000) }));
  const sent = passagesForModel(many);
  assert.equal(sent.length, 3);
  assert.ok(sent.every((passage) => passage.title.length === 120 && passage.text.length === 800));
});
