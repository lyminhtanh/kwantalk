import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import test from "node:test";
import { BASELINE_DUPLICATE_FILES, findNewDuplicateAdrFiles, parseAdrNumber } from "../../scripts/adr-duplicate-check.mjs";

test("adr guard: only NNNN- prefixed names carry a number", () => {
  assert.equal(parseAdrNumber("0105-adr-duplicate-guard.md"), "0105");
  assert.equal(parseAdrNumber("README.md"), null);
  assert.equal(parseAdrNumber("123-too-short.md"), null);
});

test("adr guard: unique numbers pass, a new duplicate number fails", () => {
  assert.deepEqual(findNewDuplicateAdrFiles(["0105-a.md", "0106-b.md"]), []);
  assert.deepEqual(
    findNewDuplicateAdrFiles(["0105-a.md", "0105-b.md"]).sort(),
    ["0105-a.md", "0105-b.md"],
  );
});

test("adr guard: the frozen baseline duplicates pass, but an extra file on a baselined number fails", () => {
  const baselined = Object.values(BASELINE_DUPLICATE_FILES).flat();
  assert.deepEqual(findNewDuplicateAdrFiles(baselined), []);
  const [firstNumber] = Object.keys(BASELINE_DUPLICATE_FILES);
  assert.deepEqual(
    findNewDuplicateAdrFiles([...baselined, `${firstNumber}-brand-new.md`]),
    [`${firstNumber}-brand-new.md`],
  );
});

test("adr guard: the real docs/adr directory has no new duplicates", async () => {
  const files = await readdir(new URL("../../docs/adr", import.meta.url));
  assert.deepEqual(findNewDuplicateAdrFiles(files), []);
});
