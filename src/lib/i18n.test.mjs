import assert from "node:assert/strict";
import test from "node:test";
import { formatQuotaReset, t, tx } from "./i18n.ts";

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

// ADR 0090: quota notices name next local midnight in the UI language, never a raw UTC time.
test("quota reset is next local midnight formatted per UI language, with no UTC anywhere", () => {
  const now = new Date(2026, 11, 10, 15, 30); // local 10 Dec 2026
  const vi = formatQuotaReset("vi", now);
  assert.ok(vi.includes("11/12"), vi);
  assert.ok(vi.includes("00:00"), vi);
  const en = formatQuotaReset("en", now);
  assert.ok(en.includes("12/11"), en);
  assert.match(en, /12:00/);
  for (const lang of ["vi", "en"]) {
    for (const key of ["card.prefetchQuota", "import.refineQuota", "notice.syncQuota"]) {
      const text = t(lang, key);
      assert.ok(text.includes("{reset}"), `${lang}/${key}: ${text}`);
      assert.ok(!text.includes("UTC"), `${lang}/${key}: ${text}`);
    }
    assert.ok(!tx(lang, "import.refineQuota", { reset: formatQuotaReset(lang, now) }).includes("UTC"));
  }
});
