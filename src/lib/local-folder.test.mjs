import assert from "node:assert/strict";
import { test } from "node:test";
import { createFolderFileStore, ensureFolderPermission, FolderPermissionError } from "./local-folder.ts";

// In-memory fake File System Access directory handle.
function fakeDir(name = "Kwankii") {
  const files = new Map();
  const dir = {
    kind: "directory",
    name,
    permission: "granted",
    queryPermission: async () => dir.permission,
    requestCount: 0,
    requestPermission: async () => { dir.requestCount += 1; return dir.permission; },
    getFileHandle: async (fileName, options) => {
      if (!files.has(fileName) && !options?.create) throw new Error("NotFound");
      return {
        kind: "file",
        name: fileName,
        getFile: async () => ({ text: async () => files.get(fileName) ?? "" }),
        createWritable: async () => ({
          write: async (data) => { files.set(fileName, data); },
          close: async () => {},
        }),
      };
    },
    removeEntry: async (fileName) => { files.delete(fileName); },
    values: async function* () {
      for (const fileName of files.keys()) yield { kind: "file", name: fileName };
    },
    files,
  };
  return dir;
}

test("folder store round-trips revision files by name", async () => {
  const dir = fakeDir();
  const store = createFolderFileStore(dir);
  await store.writeFile("dev:lesson:QQ.json", JSON.stringify({ formatVersion: 1 }));
  await store.writeFile("notes.txt", "hello");
  const listed = await store.listFiles();
  assert.deepEqual(listed.map((f) => f.name).sort(), ["dev:lesson:QQ.json", "notes.txt"]);
  assert.deepEqual(JSON.parse(listed.find((f) => f.name.startsWith("dev"))?.text ?? "{}"), { formatVersion: 1 });
  await store.deleteFile("notes.txt");
  assert.deepEqual((await store.listFiles()).map((f) => f.name), ["dev:lesson:QQ.json"]);
});

test("permission denied surfaces FolderPermissionError before IO", async () => {
  const dir = fakeDir();
  dir.permission = "denied";
  await assert.rejects(() => ensureFolderPermission(dir, "readwrite"), FolderPermissionError);
  const store = createFolderFileStore(dir);
  await assert.rejects(() => store.writeFile("x.json", "{}"), FolderPermissionError);
});

test("non-interactive sync never requests permission (listFiles/writeFile)", async () => {
  const dir = fakeDir();
  dir.permission = "prompt";
  const store = createFolderFileStore(dir);
  await assert.rejects(() => store.listFiles(), FolderPermissionError);
  assert.equal(dir.requestCount, 0);
  await assert.rejects(() => store.writeFile("x.json", "{}"), FolderPermissionError);
  assert.equal(dir.requestCount, 0);
  await assert.rejects(() => store.deleteFile("x.json"), FolderPermissionError);
  assert.equal(dir.requestCount, 0);
});

test("interactive sync requests permission then reads/writes after grant", async () => {
  const dir = fakeDir();
  dir.permission = "prompt";
  dir.requestPermission = async () => { dir.requestCount += 1; dir.permission = "granted"; return dir.permission; };
  const store = createFolderFileStore(dir, { interactive: true });
  await store.writeFile("notes.txt", "hello");
  assert.ok(dir.requestCount >= 1);
  assert.deepEqual((await store.listFiles()).map((f) => f.text), ["hello"]);
});
