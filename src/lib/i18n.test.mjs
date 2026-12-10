import assert from "node:assert/strict";
import test from "node:test";
import { t } from "./i18n.ts";

// ADR 0072: user-visible recognition/recording errors are plain sentences with a
// concrete next step; raw codes/messages belong in the console only.
test("recognition error strings exist in vi and en and carry no raw code", () => {
  const codes = ["unsupported", "no-audio", "bad-file", "microphone-unsupported", "no-microphone", "microphone-denied", "NotAllowedError", "not-allowed", "language-not-supported", "network", "generic", "noSentences", "startFail"];
  for (const lang of ["vi", "en"]) {
    for (const code of codes) {
      const text = t(lang, `notice.recognition.${code}`);
      assert.notEqual(text, `notice.recognition.${code}`, `${lang}/${code} missing`);
      assert.ok(!text.includes("("), `${lang}/${code} still shows a parenthesised code: ${text}`);
      assert.ok(!text.includes("{"), `${lang}/${code} still shows a placeholder: ${text}`);
    }
  }
});

test("recording-related notices show no raw message and name a next step", () => {
  for (const key of ["notice.micDenied", "notice.micFail", "notice.syncFail", "notice.recordingFail"]) {
    for (const lang of ["vi", "en"]) {
      const text = t(lang, key);
      assert.ok(!text.includes("{message}") && !text.includes("("), `${lang}/${key}: ${text}`);
    }
  }
  assert.match(t("vi", "notice.recordingFail"), /Thêm bài/);
  assert.match(t("en", "notice.recordingFail"), /Add lesson/);
  assert.match(t("vi", "notice.syncFail"), /Cài đặt/);
});
