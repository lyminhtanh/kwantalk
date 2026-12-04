import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { looksLikeZip, zipFormat } from "./archive.ts";

const dir = mkdtempSync(join(process.env.KIROCREW_SCRATCH ?? tmpdir(), "archive-"));
const bytes = (length, seed) => Uint8Array.from({ length }, (_, index) => (index * 31 + seed) & 0xff);

test("round trip keeps names, bytes and unicode", async () => {
  const audio = new Blob([bytes(300_000, 7)]);
  const zip = await zipFormat.write([
    { name: "backup.json", data: new Blob(['{"version":1,"lessons":[]}']) },
    { name: "audio/recordings/bài 1.webm", data: audio },
    { name: "empty.txt", data: new Blob([]) },
  ]);
  assert.equal(await looksLikeZip(zip), true);
  const reader = await zipFormat.read(zip);
  assert.deepEqual(reader.names(), ["backup.json", "audio/recordings/bài 1.webm", "empty.txt"]);
  await reader.verifyAll();
  assert.equal(await reader.text("backup.json"), '{"version":1,"lessons":[]}');
  assert.deepEqual(new Uint8Array(await (await reader.blob("audio/recordings/bài 1.webm")).arrayBuffer()), bytes(300_000, 7));
  assert.equal((await reader.blob("empty.txt")).size, 0);
});

test("a real zip tool accepts what we write", async () => {
  const zip = await zipFormat.write([
    { name: "a/one.bin", data: new Blob([bytes(70_000, 1)]) },
    { name: "two.txt", data: new Blob(["hello zip"]) },
  ]);
  const path = join(dir, "ours.zip");
  writeFileSync(path, Buffer.from(await zip.arrayBuffer()));
  const listing = execFileSync("python3", ["-c", "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(','.join(sorted(z.namelist())));print(z.read('two.txt').decode())", path]).toString();
  assert.match(listing, /a\/one\.bin,two\.txt/);
  assert.match(listing, /hello zip/);
});

test("reads a deflate zip made by another tool", async () => {
  const path = join(dir, "theirs.zip");
  execFileSync("python3", ["-c", "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED);z.writestr('backup.json','{\"x\":1}'*1000);z.writestr('audio/b.bin',bytes(5000));z.close()".replace("bytes(5000)", "bytes(range(256))*20"), path]);
  const reader = await zipFormat.read(new Blob([readFileSync(path)]));
  await reader.verifyAll();
  assert.equal((await reader.text("backup.json")).length, 7000);
  assert.equal((await reader.blob("audio/b.bin")).size, 5120);
});

test("rejects damaged and unsafe archives", async () => {
  const good = Buffer.from(await (await zipFormat.write([{ name: "a.txt", data: new Blob(["some data here"]) }])).arrayBuffer());
  const flipped = Buffer.from(good);
  flipped[40] ^= 0xff; // inside the stored data
  await assert.rejects(async () => (await zipFormat.read(new Blob([flipped]))).verifyAll(), /damaged/);
  await assert.rejects(() => zipFormat.read(new Blob(["not a zip at all"])), /not a zip/);
  await assert.rejects(() => zipFormat.read(new Blob([good.subarray(0, good.length - 10)])), /not a zip|damaged/);
  const evil = await zipFormat.write([{ name: "../evil.txt", data: new Blob(["x"]) }]);
  await assert.rejects(() => zipFormat.read(evil), /unsafe/);
  assert.equal(await looksLikeZip(new Blob(['{"version":1}'])), false);
});
