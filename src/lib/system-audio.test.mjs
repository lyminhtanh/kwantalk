import assert from "node:assert/strict";
import { test } from "node:test";

// system-audio.ts and feeds.ts touch localStorage/IndexedDB only inside
// guarded async paths, so the pure helpers and fetchSystemClip import in Node.
const { fetchSystemClip, getSystemClip, parseSystemAudioKey, systemAudioPath, systemCacheKey } = await import("./system-audio.ts");
const { itemToLesson, isSystemAudioKey } = await import("./feeds.ts");

const HASH = "a".repeat(64);
const EN = `tts:en:${HASH}`;
const VI = `tts:vi:${"b".repeat(64)}`;

test("system keys: only tts:<lang>:<64 lowercase hex> for the matching language (ADR 0169)", () => {
  assert.equal(isSystemAudioKey(EN, "en"), true);
  assert.equal(isSystemAudioKey(VI, "vi"), true);
  assert.equal(isSystemAudioKey(EN, "vi"), false);
  assert.equal(isSystemAudioKey(`tts:en:${"A".repeat(64)}`, "en"), false);
  assert.equal(isSystemAudioKey("tts:en:short", "en"), false);
  assert.equal(isSystemAudioKey(undefined, "en"), false);
  assert.deepEqual(parseSystemAudioKey(VI), { lang: "vi", hash: "b".repeat(64) });
  assert.equal(parseSystemAudioKey("nope"), null);
  assert.equal(systemAudioPath(EN), `/tts/en/${HASH}`);
  assert.equal(systemAudioPath("nope"), null);
  assert.equal(systemCacheKey(VI), `system|${VI}`);
});

test("fetchSystemClip: GETs /tts/<lang>/<hash> with the learner token, returns the blob", async () => {
  let seen;
  const blob = new Blob(["mp3"]);
  const got = await fetchSystemClip({ url: "https://feed.example/", token: "tok123" }, VI, async (url, init) => {
    seen = { url, init };
    return { ok: true, blob: async () => blob };
  });
  assert.equal(got, blob);
  assert.equal(seen.url, `https://feed.example/tts/vi/${"b".repeat(64)}`);
  assert.equal(seen.init.headers.Authorization, "Bearer tok123");
});

test("fetchSystemClip: non-ok, network failure, bad key and missing token are silent undefined", async () => {
  assert.equal(await fetchSystemClip({ url: "https://f", token: "t" }, EN, async () => ({ ok: false })), undefined);
  assert.equal(await fetchSystemClip({ url: "https://f", token: "t" }, EN, async () => { throw new Error("offline"); }), undefined);
  assert.equal(await fetchSystemClip({ url: "https://f", token: "t" }, "bad", async () => ({ ok: true, blob: async () => new Blob([]) })), undefined);
  assert.equal(await fetchSystemClip({ url: "https://f", token: "" }, EN, async () => ({ ok: true })), undefined);
});

test("getSystemClip: no feed source on this device is a silent miss, never a throw", async () => {
  assert.equal(await getSystemClip({ audioKey: EN, feedId: "feed:absent.example" }), undefined);
  assert.equal(await getSystemClip({ audioKey: EN }), undefined);
});

test("itemToLesson: keeps valid system keys on the pair, drops malformed ones, old items unaffected", () => {
  const source = { id: "feed:x.example", name: "x", url: "https://x.example", token: "t", items: [] };
  const store = { version: 1, lessons: [] };
  let n = 0;
  const lesson = itemToLesson(source, {
    id: "i1", title: "T", published: "",
    sentences: [
      { en: "Hello.", vi: "Xin chào.", en_audio_key: EN, vi_audio_key: VI },
      { en: "Bye.", vi: "Tạm biệt.", en_audio_key: "tts:en:bad" },
      { en: "Ok.", vi: "Ổn." },
    ],
  }, store, () => `id-${++n}`);
  assert.equal(lesson.pairs[0].enAudioKey, EN);
  assert.equal(lesson.pairs[0].viAudioKey, VI);
  assert.equal(lesson.pairs[1].enAudioKey, undefined);
  assert.equal(lesson.pairs[2].enAudioKey, undefined);
  assert.equal(lesson.pairs[2].viAudioKey, undefined);
});
