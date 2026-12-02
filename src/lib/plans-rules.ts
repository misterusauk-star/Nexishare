// Plans and billing: pure rules (no database, no network).
import { LIMIT_KEYS, parseLimit, type LimitKey } from "./limits.ts";

export const INTERVALS = ["month", "six_months", "year"] as const;
export type Interval = (typeof INTERVALS)[number];
export const INTERVAL_LABELS: Record<Interval, string> = { month: "Monthly", six_months: "Every 6 months", year: "Yearly" };
export const INTERVAL_PER: Record<Interval, string> = { month: "month", six_months: "6 months", year: "year" };
/** How Stripe counts each interval. */
export const STRIPE_RECURRING: Record<Interval, { interval: "month" | "year"; interval_count: number }> = {
  month: { interval: "month", interval_count: 1 },
  six_months: { interval: "month", interval_count: 6 },
  year: { interval: "year", interval_count: 1 },
};
export const isInterval = (v: unknown): v is Interval => typeof v === "string" && (INTERVALS as readonly string[]).includes(v);

export type Mode = "test" | "live";
export const isMode = (v: unknown): v is Mode => v === "test" || v === "live";

export type PlanLimits = Partial<Record<LimitKey, number>>;
export type Cents = Partial<Record<Interval, number>>;

export const FEATURE_KEYS = ["detailed_analytics"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export const FEATURE_LABELS: Record<FeatureKey, string> = { detailed_analytics: "Detailed analytics (countries, devices, browsers, referrers, history over 7 days, CSV export)" };
export type PlanFeatures = Partial<Record<FeatureKey, boolean>>;
/** Free accounts see the totals, the last 7 days and the top links. */
export const BASIC_ANALYTICS_DAYS = 7;

export interface PlanSeed {
  code: string; name: string; description: string; free: boolean; credits: number; limits: PlanLimits; features: PlanFeatures; prices: Cents;
}

/** The plans created by the migration. The administrator edits every number. Free is strict on purpose: the API works, but slowly. */
export const DEFAULT_PLANS: PlanSeed[] = [
  { code: "free", name: "Free", description: "For trying it out.", free: true, credits: 10, features: {},
    limits: { api_per_minute: 10, api_per_day: 200, max_links: 25, max_api_keys: 1, geo_per_link: 3, geo_links: 3, health_checks_per_hour: 5 }, prices: {} },
  { code: "plus", name: "Plus", description: "For a creator or a small shop.", free: false, credits: 100, features: { detailed_analytics: true },
    limits: { api_per_minute: 60, api_per_day: 5000, max_links: 1000, max_api_keys: 5, geo_per_link: 20, geo_links: 100, health_checks_per_hour: 60 },
    prices: { month: 500, six_months: 2700, year: 5000 } },
  { code: "pro", name: "Pro", description: "For a busy brand or a small team.", free: false, credits: 500, features: { detailed_analytics: true },
    limits: { api_per_minute: 120, api_per_day: 25000, max_links: 10000, max_api_keys: 10, geo_per_link: 30, geo_links: 1000, health_checks_per_hour: 200 },
    prices: { month: 1200, six_months: 6500, year: 12000 } },
  { code: "business", name: "Business", description: "For agencies and heavy API use.", free: false, credits: 2500, features: { detailed_analytics: true },
    limits: { api_per_minute: 300, api_per_day: 100000, max_links: 100000, max_api_keys: 25, geo_per_link: 50, geo_links: 10000, health_checks_per_hour: 500 },
    prices: { month: 2900, six_months: 15900, year: 29000 } },
];

/** "12", "12.5" or "12.50" to cents. Empty means no price. */
export function parsePrice(v: string): { ok: true; cents: number | null } | { ok: false; error: string } {
  const t = v.trim();
  if (t === "") return { ok: true, cents: null };
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) return { ok: false, error: "Enter a price like 12 or 12.50." };
  const c = Math.round(Number(t) * 100);
  if (c < 100) return { ok: false, error: "The lowest price is 1.00." };
  return { ok: true, cents: c };
}

export const formatPrice = (cents: number, currency: string): string => {
  const n = (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
  return currency.toLowerCase() === "usd" ? `$${n}` : `${n} ${currency.toUpperCase()}`;
};

/** What one month costs at this interval: shown so the longer terms read as the better deal. */
export const perMonth = (cents: number, i: Interval): number => Math.round(cents / (i === "month" ? 1 : i === "six_months" ? 6 : 12));

export interface PlanInput { name: string; description: string; credits: number; enabled: boolean; limits: PlanLimits; features: PlanFeatures; prices: Cents }

export function parsePlanInput(raw: Record<string, unknown>, free: boolean): { ok: true; value: PlanInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const str = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string).trim() : "");
  const name = str("name");
  if (name.length < 2 || name.length > 40) errors.name = "Use 2 to 40 characters.";
  const description = str("description");
  if (description.length > 160) errors.description = "Keep it under 160 characters.";
  const credits = Number(str("credits") || "0");
  if (!Number.isInteger(credits) || credits < 0 || credits > 1_000_000) errors.credits = "Use a whole number from 0 to 1,000,000.";
  const limits: PlanLimits = {};
  for (const k of LIMIT_KEYS) {
    const r = parseLimit(k, str(`limit_${k}`));
    if (!r.ok) errors[`limit_${k}`] = r.error; else if (r.value !== null) limits[k] = r.value;
  }
  const features: PlanFeatures = {};
  for (const f of FEATURE_KEYS) features[f] = raw[`feature_${f}`] === "on" || raw[`feature_${f}`] === "1" || raw[`feature_${f}`] === true;
  const prices: Cents = {};
  const enabled = raw.enabled === "on" || raw.enabled === true || raw.enabled === "1" || free;
  if (!free) {
    for (const i of INTERVALS) {
      const r = parsePrice(str(`price_${i}`));
      if (!r.ok) errors[`price_${i}`] = r.error; else if (r.cents !== null) prices[i] = r.cents;
    }
    if (enabled && !Object.keys(prices).length && !Object.keys(errors).some((k) => k.startsWith("price_"))) errors.price_month = "Set at least one price, or turn the plan off.";
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, description, credits, enabled, limits, features, prices } };
}

/** The limits JSON column: only known keys with positive whole numbers. */
export function parseLimitsJson(s: string | null | undefined): PlanLimits {
  if (!s) return {};
  try {
    const o = JSON.parse(s) as Record<string, unknown>;
    const out: PlanLimits = {};
    for (const k of LIMIT_KEYS) { const v = Number(o[k]); if (Number.isInteger(v) && v > 0) out[k] = v; }
    return out;
  } catch { return {}; }
}

export function parseFeaturesJson(s: string | null | undefined): PlanFeatures {
  if (!s) return {};
  try { const o = JSON.parse(s) as Record<string, unknown>; const out: PlanFeatures = {}; for (const f of FEATURE_KEYS) if (o[f] === true) out[f] = true; return out; } catch { return {}; }
}

/** Without detailed analytics the period is capped at 7 days. */
export const clampAnalyticsDays = (days: number, detailed: boolean): number => (detailed ? days : Math.min(days, BASIC_ANALYTICS_DAYS));

/** Basic analytics: the breakdown lists are emptied (the totals and the daily series stay). */
export function lockBreakdowns<T extends { countries: unknown[]; devices: unknown[]; browsers: unknown[]; referrers: unknown[]; campaigns: unknown[] }>(s: T, detailed: boolean): T {
  return detailed ? s : { ...s, countries: [], devices: [], browsers: [], referrers: [], campaigns: [] };
}

/** "2026-12" in UTC. Credits reset when this changes. */
export const monthKey = (d: Date = new Date()): string => d.toISOString().slice(0, 7);

// ---- Stripe ----

export const STRIPE_STATUS_PAID = new Set(["active", "trialing", "past_due"]);
/** Stripe gives up on these: the account goes back to Free. */
export const STRIPE_STATUS_ENDED = new Set(["canceled", "unpaid", "incomplete_expired"]);

/** Checks the Stripe-Signature header (t=timestamp,v1=hex) against the raw body. Pure apart from the injected HMAC. */
export function verifyStripeSignature(
  payload: string, header: string, secret: string, nowSec: number, hmacHex: (data: string, secret: string) => string, toleranceSec = 300,
): boolean {
  if (!header || !secret) return false;
  let t = 0; const sigs: string[] = [];
  for (const part of header.split(",")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim(); const v = part.slice(i + 1).trim();
    if (k === "t") t = Number(v); else if (k === "v1") sigs.push(v);
  }
  if (!Number.isFinite(t) || t <= 0 || !sigs.length) return false;
  if (Math.abs(nowSec - t) > toleranceSec) return false;
  const expected = hmacHex(`${t}.${payload}`, secret);
  return sigs.some((s) => s.length === expected.length && s === expected);
}

/** Stripe wants form-encoded bodies with bracket names: { a: { b: 1 }, c: [x] } becomes a[b]=1&c[0]=x. */
export function stripeForm(o: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => { if (x !== null && typeof x === "object") out.push(...stripeForm(x as Record<string, unknown>, `${key}[${i}]`)); else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(x))}`); });
    else if (typeof v === "object") out.push(...stripeForm(v as Record<string, unknown>, key));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

export function secretKeyLooksRight(mode: Mode, key: string): boolean {
  return mode === "test" ? /^(sk|rk)_test_[A-Za-z0-9]{10,}$/.test(key) : /^(sk|rk)_live_[A-Za-z0-9]{10,}$/.test(key);
}
export const webhookSecretLooksRight = (s: string): boolean => /^whsec_[A-Za-z0-9+/=_-]{10,}$/.test(s);
