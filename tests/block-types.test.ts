import test from "node:test";
import assert from "node:assert/strict";
import { normalizeBlockType } from "../src/lib/block-types.ts";

test("alternative block names map to the real type", () => {
  assert.equal(normalizeBlockType("signup"), "subscribe");
  assert.equal(normalizeBlockType(" Email-Signup "), "subscribe");
  assert.equal(normalizeBlockType("subscribe"), "subscribe");
  assert.equal(normalizeBlockType("poll"), "poll");
  assert.equal(normalizeBlockType("nonsense"), "nonsense");
});
