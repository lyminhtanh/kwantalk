import assert from "node:assert/strict";
import { test } from "node:test";
import { isDriveOriginSupported, isGoogleDriveConfigured, isStoredTokenUsable, parseStoredDriveToken } from "./auth.ts";
import { parseRecordingFileName, recordingFileName, revisionFileName, revisionKeyFromFileName, voiceFileName } from "./drive.ts";

test("revision file names round-trip the sync key", () => {
  const key = "device-1:progress:bGVzc29uLTE";
  assert.equal(revisionKeyFromFileName(revisionFileName(key)), key);
  assert.equal(revisionKeyFromFileName("notes.txt"), null);
});

test("recording file names carry the lesson, time and duration", () => {
  const name = recordingFileName("device-1", "lesson-ä_1", 1730000000000, 4200);
  assert.deepEqual(parseRecordingFileName(name), { lessonId: "lesson-ä_1", updatedAtMs: 1730000000000, durationMs: 4200, deviceId: "device-1" });
  assert.equal(parseRecordingFileName(voiceFileName("abc123")), null);
  assert.equal(parseRecordingFileName("recording_garbage.audio"), null);
});

test("only the production domain and local hosts may sign in with Google", () => {
  assert.equal(isGoogleDriveConfigured(""), false);
  assert.equal(isGoogleDriveConfigured("client-123"), true);
  assert.equal(isDriveOriginSupported("kwantalk.vercel.app"), true);
  assert.equal(isDriveOriginSupported("pimsleur-webapp.vercel.app"), true);
  assert.equal(isDriveOriginSupported("localhost"), true);
  assert.equal(isDriveOriginSupported("127.0.0.1"), true);
  assert.equal(isDriveOriginSupported("preview-abc.vercel.app"), false);
  assert.equal(isDriveOriginSupported("example.com"), false);
});

test("stored drive token parses without the legacy email field", () => {
  const value = JSON.stringify({ token: "tok", expiresAt: 1, email: "a@b.c" });
  assert.deepEqual(parseStoredDriveToken(value), { token: "tok", expiresAt: 1 });
  assert.deepEqual(parseStoredDriveToken(JSON.stringify({ token: "tok" })), { token: "tok", expiresAt: 0 });
  assert.equal(parseStoredDriveToken(null), null);
  assert.equal(parseStoredDriveToken("nope"), null);
  assert.equal(parseStoredDriveToken(JSON.stringify({ expiresAt: 1 })), null);
});

test("stored drive token is only usable well inside its lifetime", () => {
  const now = 1_700_000_000_000;
  assert.equal(isStoredTokenUsable({ token: "tok", expiresAt: now + 3_600_000 }, now), true);
  assert.equal(isStoredTokenUsable({ token: "tok", expiresAt: now + 30_000 }, now), false);
  assert.equal(isStoredTokenUsable({ token: "tok", expiresAt: now - 1 }, now), false);
  assert.equal(isStoredTokenUsable({ token: "tok", expiresAt: 0 }, now), false);
  assert.equal(isStoredTokenUsable(null, now), false);
});

import { isIntermediaryDeployHost } from "./auth.ts";

test("intermediary deploy hosts are exactly pages.dev and github.io (ADR 0124)", () => {
  assert.equal(isIntermediaryDeployHost("kwantalk.pages.dev"), true);
  assert.equal(isIntermediaryDeployHost("lyminhtanh.github.io"), true);
  assert.equal(isIntermediaryDeployHost("kwantalk.vercel.app"), false);
  assert.equal(isIntermediaryDeployHost("localhost"), false);
  assert.equal(isIntermediaryDeployHost("127.0.0.1"), false);
  assert.equal(isIntermediaryDeployHost("example.com"), false);
  assert.equal(isIntermediaryDeployHost("pages.dev.evil.com"), false);
});
