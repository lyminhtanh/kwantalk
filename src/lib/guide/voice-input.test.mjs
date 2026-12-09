import assert from "node:assert/strict";
import { test } from "node:test";
import { appendTranscript, voiceErrorNotice } from "./voice-input.ts";

test("recognised words fill the box after what is typed, without sending", () => {
  assert.equal(appendTranscript("", " chuyển bài "), "chuyển bài");
  assert.equal(appendTranscript("Làm sao", "chuyển bài?"), "Làm sao chuyển bài?");
  assert.equal(appendTranscript("Làm sao ", "  "), "Làm sao ");
});

test("errors become short plain notices", () => {
  assert.match(voiceErrorNotice("not-allowed"), /cho phép micro/);
  assert.match(voiceErrorNotice("unsupported"), /gõ câu hỏi/);
  assert.match(voiceErrorNotice(undefined, true), /Chưa nghe thấy/);
});
