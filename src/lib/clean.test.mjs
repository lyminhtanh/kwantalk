import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cleanPaste, splitLine, stripSubtitleCues } from "./clean.ts";

// Pasted from a real JP Tutor Discord message: a heading, then English and Vietnamese run together.
const DISCORD = `Các câu nổi bật (có trong flashcard)
And you might soon be hungry as well because we're going to talk about breakfast. Và bạn có thể sẽ sớm thấy đói vì chúng ta chuẩn bị nói về bữa sáng.
For you then, breakfast is the most important meal of the day. Đối với bạn, bữa sáng là bữa ăn quan trọng nhất trong ngày.
The expression means have a big breakfast and a small dinner. Cụm từ này có nghĩa là ăn sáng thịnh soạn và ăn tối đạm bạc.
And so, if you can eat a large breakfast in the morning, your body's going to be better at metabolising that food. Và vì thế, nếu bạn ăn một bữa sáng lớn vào buổi sáng, cơ thể bạn sẽ chuyển hóa thức ăn tốt hơn.
Your blood sugar levels won't spike as high if you eat earlier in the day. Mức đường trong máu của bạn sẽ không tăng vọt quá cao nếu bạn ăn sớm hơn trong ngày.
Metabolism is a word that refers to the chemical processes in your body. Trao đổi chất là từ chỉ các quá trình hóa học trong cơ thể bạn.
Now, people often don't eat breakfast, sometimes because they don't have time. Giờ đây, mọi người thường không ăn sáng, đôi khi vì họ không có thời gian.
People who have a regular breakfast are actually leaner. Những người ăn sáng đều đặn thực ra gầy hơn.
Appetite control is where your brain decides how much you should eat. Kiểm soát cảm giác thèm ăn là khi bộ não quyết định bạn nên ăn bao nhiêu.
Once again, our six minutes are up, but why not head over to our website to try the quiz? Một lần nữa, sáu phút của chúng ta đã hết, nhưng tại sao không ghé thăm trang web để làm bài trắc nghiệm?`;

test("the Discord paste becomes ten clean pairs and loses its heading", () => {
  const { text, summary } = cleanPaste(DISCORD);
  const lines = text.split("\n");
  assert.equal(lines.length, 10);
  assert.deepEqual(summary, { split: 10, dropped: ["Các câu nổi bật (có trong flashcard)"], vietnameseOnly: 0 });
  assert.equal(lines[0], "And you might soon be hungry as well because we're going to talk about breakfast. | Và bạn có thể sẽ sớm thấy đói vì chúng ta chuẩn bị nói về bữa sáng.");
  // a Vietnamese sentence whose first word has no accent
  assert.equal(lines[5], "Metabolism is a word that refers to the chemical processes in your body. | Trao đổi chất là từ chỉ các quá trình hóa học trong cơ thể bạn.");
  // a question mark ends the English part
  assert.match(lines[9], /try the quiz\? \| Một lần nữa/);
  for (const line of lines) assert.equal(line.split("|").length, 2);
});

test("English that holds several sentences is kept whole until the Vietnamese starts", () => {
  assert.deepEqual(splitLine("I live in London. It is big. Tôi sống ở London. Nó rất lớn."), { en: "I live in London. It is big.", vi: "Tôi sống ở London. Nó rất lớn." });
});

test("lines that are already paired, English only, or without a clear cut are left as they are", () => {
  const input = "Good morning. | Chào buổi sáng.\nSee you soon.\nHello there. World.\nTôi muốn một tách cà phê.";
  const { text, summary } = cleanPaste(input);
  assert.equal(text, input);
  assert.deepEqual(summary, { split: 0, dropped: [], vietnameseOnly: 1 });
});

test("accented English words do not hide the cut, and English headings are never dropped", () => {
  assert.equal(splitLine("We went to a café. Chúng tôi đã đến một quán cà phê."), null); // left has an accent: left for the AI
  const { text, summary } = cleanPaste("Key sentences\nGood morning everyone");
  assert.equal(text, "Key sentences\nGood morning everyone");
  assert.deepEqual(summary.dropped, []);
});

test("blank lines and Windows line endings survive", () => {
  const { text } = cleanPaste("Good morning. Chào buổi sáng.\r\n\r\nSee you. Hẹn gặp lại.");
  assert.equal(text, "Good morning. | Chào buổi sáng.\n\nSee you. | Hẹn gặp lại.");
});

test("a long Vietnamese paragraph without punctuation is not mistaken for a heading", () => {
  const long = "Đây là một đoạn văn tiếng Việt rất dài không có dấu chấm nào cả nhưng có nhiều hơn mười hai từ trong đó";
  assert.deepEqual(cleanPaste(long).summary.dropped, []);
});

test("the sample SRT fixture: no cue numbers, no timestamps, no tags, broken cue merged (ADR 0055)", () => {
  const srt = readFileSync(new URL("../../e2e/fixtures/sample.srt", import.meta.url), "utf8");
  const lines = stripSubtitleCues(srt).split("\n").filter(Boolean);
  assert.equal(lines.length, 60);
  for (const line of lines) {
    assert.ok(!line.includes("-->"), line);
    assert.ok(!/^\d+$/.test(line), line);
    assert.ok(!/<[^>]+>/.test(line), line);
  }
  // cue 10 was split mid-sentence ("...sentence number" / "10 for learning...")
  const merged = lines.find((l) => l.includes("number 10"));
  assert.ok(merged.includes("for learning practice today."));
  const short = lines.filter((l) => l.trim().split(/\s+/).length <= 22).length;
  assert.ok(short / lines.length >= 0.95, `${short}/${lines.length}`);
  // offline preview path: cleanPaste over the same fixture stays clean
  const { text } = cleanPaste(srt);
  assert.ok(!text.includes("-->"));
});

test("VTT header and cue tags are dropped; plain text is untouched", () => {
  const vtt = "WEBVTT\n\n00:00.000 --> 00:02.000\n<i>Hello</i> <b>world.</b>\n\n2\n00:02.000 --> 00:04.000\nSecond line here\ncontinues on.\n";
  assert.equal(stripSubtitleCues(vtt), "Hello world.\nSecond line here continues on.");
  assert.equal(stripSubtitleCues("Just a sentence.\n42\nAnother one."), "Just a sentence.\n42\nAnother one.");
});
