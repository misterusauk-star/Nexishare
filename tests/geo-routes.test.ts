import test from "node:test";
import assert from "node:assert/strict";

import { routingConflict } from "../src/lib/geo-routes.ts";
test("device destinations and country routes never mix", () => {
  assert.equal(routingConflict(true, false, "geo"), null);
  assert.equal(routingConflict(false, true, "device"), null);
  assert.match(routingConflict(true, true, "geo") ?? "", /device destinations first/);
  assert.match(routingConflict(true, true, "device") ?? "", /country routes first/);
});
