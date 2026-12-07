import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { answerPageIds, buildPassages, pageIdByTitle, relatedPageIds, searchPassages } from "./passages.ts";

const pages = JSON.parse(readFileSync(new URL("./pages.json", import.meta.url), "utf8"));
const evalSet = JSON.parse(readFileSync(new URL("./retrieval.eval.json", import.meta.url), "utf8"));
const passages = buildPassages(pages);

test("every page is cut into passages that keep the page title and stay short", () => {
  for (const page of pages) {
    const own = passages.filter((passage) => passage.pageId === page.id);
    assert.ok(own.length >= 1, `${page.id} has no passage`);
    assert.ok(own.every((passage) => passage.title === page.title));
    assert.ok(own.every((passage) => passage.text.length <= 700), `${page.id} has a very long passage`);
    assert.equal(own.map((passage) => passage.text).join("\n"), page.body.split("\n").map((line) => line.trim()).filter(Boolean).join("\n"));
  }
});

test("the right page is among the top 3 passages for at least 90% of the sample questions", () => {
  const misses = [];
  for (const { q, page } of evalSet.answerable) {
    const top = searchPassages(q, passages, 3).map((hit) => hit.passage.pageId);
    if (!top.includes(page)) misses.push(`${q} -> wanted ${page}, got ${top.join(",") || "nothing"}`);
  }
  const rate = 1 - misses.length / evalSet.answerable.length;
  assert.ok(rate >= 0.9, `top-3 hit rate ${(rate * 100).toFixed(0)}%\n${misses.join("\n")}`);
});

test("the answer pages name the right page first for at least 80% of the sample questions", () => {
  let first = 0;
  const misses = [];
  for (const { q, page } of evalSet.answerable) {
    const ids = answerPageIds(q, passages);
    if (ids[0] === page) first += 1;
    else misses.push(`${q} -> wanted ${page}, got ${ids.join(",") || "nothing"}`);
  }
  const rate = first / evalSet.answerable.length;
  assert.ok(rate >= 0.8, `first-page rate ${(rate * 100).toFixed(0)}%\n${misses.join("\n")}`);
});

test("related pages are weaker matches that skip the pages already shown", () => {
  for (const { q } of evalSet.answerable) {
    const shown = answerPageIds(q, passages, 4);
    const related = relatedPageIds(q, passages, shown);
    assert.ok(related.length <= 3, `${q}: more than 3 related pages`);
    assert.ok(related.every((id) => !shown.includes(id)), `${q}: related repeats a shown page`);
    assert.ok(new Set(related).size === related.length, `${q}: related has a duplicate`);
  }
  assert.deepEqual(relatedPageIds("xyzzy plugh", passages), []);
});

test("a page is found by its exact title, case aside, and by nothing else", () => {
  const page = pages[0];
  assert.equal(pageIdByTitle(pages, page.title), page.id);
  assert.equal(pageIdByTitle(pages, ` ${page.title.toUpperCase()} `), page.id);
  assert.equal(pageIdByTitle(pages, page.title.slice(0, -1)), null);
  assert.equal(pageIdByTitle(pages, "no such page"), null);
});

test("questions with no answer get no page", () => {
  const wrong = evalSet.unanswerable.filter((q) => answerPageIds(q, passages).length > 0);
  assert.deepEqual(wrong, []);
});
