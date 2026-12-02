import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { DEFAULT_PLANS, STRIPE_RECURRING, clampAnalyticsDays, parseFeaturesJson, formatPrice, monthKey, parseLimitsJson, parsePlanInput, parsePrice, perMonth, secretKeyLooksRight, stripeForm, verifyStripeSignature, webhookSecretLooksRight } from "../src/lib/plans-rules.ts";
import { DEFAULT_LIMITS, LIMIT_BOUNDS, LIMIT_KEYS } from "../src/lib/limits.ts";

test("default plans: free plus three paid, every paid plan priced and inside the limit bounds", () => {
  assert.deepEqual(DEFAULT_PLANS.map((p) => p.code), ["free", "plus", "pro", "business"]);
  assert.equal(DEFAULT_PLANS.filter((p) => p.free).length, 1);
  for (const p of DEFAULT_PLANS.filter((x) => !x.free)) {
    assert.ok(p.prices.month && p.prices.six_months && p.prices.year && p.features.detailed_analytics, p.code);
    assert.ok(p.prices.six_months! < p.prices.month! * 6 && p.prices.year! < p.prices.month! * 12, `${p.code} longer terms are cheaper`);
    for (const k of LIMIT_KEYS) { const v = p.limits[k]!; assert.ok(v >= LIMIT_BOUNDS[k][0] && v <= LIMIT_BOUNDS[k][1], `${p.code} ${k}`); assert.ok(v > DEFAULT_LIMITS[k], `${p.code} ${k} beats the default`); }
  }
});

test("free is strict and has no detailed analytics", () => {
  const f = DEFAULT_PLANS[0];
  assert.ok(!f.features.detailed_analytics);
  for (const k of LIMIT_KEYS) assert.ok(f.limits[k]! <= DEFAULT_LIMITS[k], k);
  assert.equal(f.limits.max_api_keys, 1);
  assert.equal(clampAnalyticsDays(90, false), 7);
  assert.equal(clampAnalyticsDays(90, true), 90);
  assert.equal(clampAnalyticsDays(3, false), 3);
  assert.deepEqual(parseFeaturesJson('{"detailed_analytics":true,"x":true}'), { detailed_analytics: true });
});

test("prices", () => {
  assert.deepEqual(parsePrice("12.5"), { ok: true, cents: 1250 });
  assert.deepEqual(parsePrice(""), { ok: true, cents: null });
  assert.equal(parsePrice("0.5").ok, false);
  assert.equal(parsePrice("12.555").ok, false);
  assert.equal(formatPrice(1200, "usd"), "$12");
  assert.equal(formatPrice(1250, "eur"), "12.50 EUR");
  assert.equal(perMonth(2700, "six_months"), 450);
  assert.deepEqual(STRIPE_RECURRING.six_months, { interval: "month", interval_count: 6 });
});

test("plan form", () => {
  const ok = parsePlanInput({ name: "Pro", credits: "500", enabled: "on", price_month: "12", limit_max_links: "5000" }, false);
  assert.ok(ok.ok && ok.value.features.detailed_analytics === false);
  assert.ok(ok.ok && ok.value.prices.month === 1200 && ok.value.limits.max_links === 5000 && ok.value.credits === 500);
  const none = parsePlanInput({ name: "Pro", enabled: "on" }, false);
  assert.ok(!none.ok && none.errors.price_month);
  const off = parsePlanInput({ name: "Pro" }, false);
  assert.ok(off.ok && !off.value.enabled);
  const free = parsePlanInput({ name: "Free", credits: "10" }, true);
  assert.ok(free.ok && free.value.enabled);
  const bad = parsePlanInput({ name: "P", credits: "x", limit_max_links: "0" }, true);
  assert.ok(!bad.ok && bad.errors.name && bad.errors.credits && bad.errors.limit_max_links);
});

test("limits json and month key", () => {
  assert.deepEqual(parseLimitsJson('{"max_links":50,"nope":1,"geo_links":-3}'), { max_links: 50 });
  assert.deepEqual(parseLimitsJson("not json"), {});
  assert.equal(monthKey(new Date("2026-12-01T00:00:00Z")), "2026-12");
});

const hm = (d: string, s: string) => createHmac("sha256", s).update(d).digest("hex");
test("stripe signature", () => {
  const body = '{"id":"evt_1"}'; const t = 1_800_000_000; const sec = "whsec_testtesttest";
  const good = `t=${t},v1=${hm(`${t}.${body}`, sec)}`;
  assert.equal(verifyStripeSignature(body, good, sec, t + 10, hm), true);
  assert.equal(verifyStripeSignature(body + " ", good, sec, t + 10, hm), false);
  assert.equal(verifyStripeSignature(body, good, "whsec_other_other", t + 10, hm), false);
  assert.equal(verifyStripeSignature(body, good, sec, t + 1000, hm), false);
  assert.equal(verifyStripeSignature(body, "", sec, t, hm), false);
  assert.equal(verifyStripeSignature(body, `t=${t},v1=abc,v1=${hm(`${t}.${body}`, sec)}`, sec, t, hm), true);
});

test("stripe form encoding and key shapes", () => {
  assert.deepEqual(stripeForm({ mode: "subscription", line_items: [{ price: "price_1", quantity: 1 }], metadata: { user_id: 7 }, skip: undefined }),
    ["mode=subscription", "line_items%5B0%5D%5Bprice%5D=price_1", "line_items%5B0%5D%5Bquantity%5D=1", "metadata%5Buser_id%5D=7"]);
  assert.equal(secretKeyLooksRight("test", "sk_test_abcdefghij1234"), true);
  assert.equal(secretKeyLooksRight("live", "sk_test_abcdefghij1234"), false);
  assert.equal(webhookSecretLooksRight("whsec_abcdefghij1234"), true);
  assert.equal(webhookSecretLooksRight("abc"), false);
});
