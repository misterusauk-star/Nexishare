import test from "node:test";
import assert from "node:assert/strict";
import { parseLinksCsv, splitCsv, CSV_MAX_ROWS } from "../src/lib/csv-import.ts";

test("splits quotes, commas and line breaks inside quotes", () => {
  assert.deepEqual(splitCsv('a,"b,c","d ""x"""\r\n1,2,3\n'), [["a", "b,c", 'd "x"'], ["1", "2", "3"]]);
  assert.deepEqual(splitCsv('a,"two\nlines"'), [["a", "two\nlines"]]);
});

test("maps flexible headers and skips empty cells", () => {
  const r = parseLinksCsv("﻿URL, Short name ,Tags,Title\nhttps://a.com,promo,\"x, y\",\nhttps://b.com,,,Hello\n");
  assert.equal(r.error, undefined);
  assert.deepEqual(r.items, [{ target_url: "https://a.com", slug: "promo", tags: "x, y" }, { target_url: "https://b.com", title: "Hello" }]);
  assert.deepEqual(r.lines, [2, 3]);
});

test("rejects missing url column, empty body and too many rows", () => {
  assert.match(parseLinksCsv("slug,title\na,b").error!, /url/);
  assert.match(parseLinksCsv("url\n").error!, /no links/);
  assert.match(parseLinksCsv("").error!, /empty/);
  const big = "url\n" + Array.from({ length: CSV_MAX_ROWS + 1 }, (_, i) => `https://e.com/${i}`).join("\n");
  assert.match(parseLinksCsv(big).error!, /up to 200/);
});
