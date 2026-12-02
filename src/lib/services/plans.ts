import { exec, query, queryOne } from "../db";
import { getSetting } from "../settings";
import {
  isMode, parseFeaturesJson, parseLimitsJson, STRIPE_STATUS_PAID, clampAnalyticsDays,
  type Cents, type Interval, type Mode, type PlanFeatures, type PlanInput, type PlanLimits,
} from "../plans-rules.ts";

export interface StripeIds { product?: string; prices?: Partial<Record<Interval, { id: string; cents: number; currency: string }>> }
export interface PlanRow {
  id: number; code: string; name: string; description: string; sort: number; is_free: boolean; enabled: boolean;
  ai_credits: number; limits: PlanLimits; features: PlanFeatures; prices: Cents; stripe: Partial<Record<Mode, StripeIds>>;
}

interface Raw {
  id: number; code: string; name: string; description: string; sort: number; is_free: number; enabled: number; ai_credits: number;
  limits: string | null; features: string | null; price_month: number | null; price_six_months: number | null; price_year: number | null; stripe_ids: string | null;
}

function shape(r: Raw): PlanRow {
  const prices: Cents = {};
  if (r.price_month) prices.month = Number(r.price_month);
  if (r.price_six_months) prices.six_months = Number(r.price_six_months);
  if (r.price_year) prices.year = Number(r.price_year);
  let stripe: PlanRow["stripe"] = {};
  try { stripe = r.stripe_ids ? (JSON.parse(r.stripe_ids) as PlanRow["stripe"]) : {}; } catch { stripe = {}; }
  return { id: r.id, code: r.code, name: r.name, description: r.description, sort: r.sort, is_free: !!r.is_free, enabled: !!r.enabled, ai_credits: Number(r.ai_credits), limits: parseLimitsJson(r.limits), features: parseFeaturesJson(r.features), prices, stripe };
}

export async function listPlans(): Promise<PlanRow[]> {
  const rows = await query<Raw>("SELECT id, code, name, description, sort, is_free, enabled, ai_credits, limits, features, price_month, price_six_months, price_year, stripe_ids FROM plans ORDER BY sort, id");
  return rows.map(shape);
}
export async function getPlan(id: number): Promise<PlanRow | null> {
  return (await listPlans()).find((p) => p.id === id) ?? null;
}

export async function savePlan(id: number, p: PlanInput): Promise<boolean> {
  const cur = await getPlan(id);
  if (!cur) return false;
  await exec(
    "UPDATE plans SET name = ?, description = ?, enabled = ?, ai_credits = ?, limits = ?, features = ?, price_month = ?, price_six_months = ?, price_year = ? WHERE id = ?",
    [p.name, p.description, cur.is_free ? 1 : p.enabled ? 1 : 0, p.credits, JSON.stringify(p.limits), JSON.stringify(p.features), cur.is_free ? null : p.prices.month ?? null, cur.is_free ? null : p.prices.six_months ?? null, cur.is_free ? null : p.prices.year ?? null, id],
  );
  forgetPlans();
  return true;
}

export async function saveStripeIds(id: number, mode: Mode, ids: StripeIds): Promise<void> {
  const cur = await getPlan(id);
  if (!cur) return;
  await exec("UPDATE plans SET stripe_ids = ? WHERE id = ?", [JSON.stringify({ ...cur.stripe, [mode]: ids }), id]);
  forgetPlans();
}

export async function stripeMode(): Promise<Mode> {
  const m = await getSetting("stripe_mode");
  return isMode(m) ? m : "test";
}

export interface SubRow { id: number; user_id: number; mode: Mode; plan_id: number; billing_interval: Interval; status: string; stripe_subscription_id: string; current_period_end: Date | null; cancel_at_period_end: number }

/** The subscription that counts right now: the one made in the mode the site is in (test and live never mix). */
export async function activeSubscription(userId: number): Promise<SubRow | null> {
  const mode = await stripeMode();
  const s = await queryOne<SubRow>("SELECT id, user_id, mode, plan_id, billing_interval, status, stripe_subscription_id, current_period_end, cancel_at_period_end FROM subscriptions WHERE user_id = ? AND mode = ?", [userId, mode]);
  return s && STRIPE_STATUS_PAID.has(s.status) ? s : null;
}

export interface AccountPlan { plan: PlanRow; sub: SubRow | null; admin: boolean }

const cache = new Map<number, { at: number; v: AccountPlan | null }>();
const TTL = 30_000;
export const forgetPlans = (userId?: number) => { if (userId === undefined) cache.clear(); else cache.delete(userId); };

/** The plan an account is on: its paid plan while the subscription lasts, otherwise Free. null when plans are not set up yet (migration 023). */
export async function planOf(userId: number): Promise<AccountPlan | null> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  let v: AccountPlan | null = null;
  try {
    const [plans, u, sub] = await Promise.all([
      listPlans(), queryOne<{ role: string }>("SELECT role FROM users WHERE id = ?", [userId]), activeSubscription(userId),
    ]);
    const free = plans.find((p) => p.is_free) ?? null;
    const paid = sub ? plans.find((p) => p.id === sub.plan_id) ?? null : null;
    const plan = paid ?? free;
    if (plan) v = { plan, sub: paid ? sub : null, admin: u?.role === "super_admin" };
  } catch { v = null; }
  cache.set(userId, { at: Date.now(), v });
  if (cache.size > 2000) cache.clear();
  return v;
}

/** The plan's own limits (empty when the plan leaves a box empty, so the site-wide value applies). */
export async function planLimitsFor(userId: number): Promise<PlanLimits> {
  return (await planOf(userId))?.plan.limits ?? {};
}

export async function monthlyCreditsFor(userId: number): Promise<number> {
  return (await planOf(userId))?.plan.ai_credits ?? 0;
}

export interface Access { detailedAnalytics: boolean; maxDays: number }
/** What the analytics may show for this account. Super admins and plans with the feature see everything. */
export async function analyticsAccess(userId: number): Promise<Access> {
  const p = await planOf(userId);
  // Before plans exist (migration 023 not run) nothing is locked, so a site is never broken by a missing update.
  const detailed = !p || p.admin || !!p.plan.features.detailed_analytics;
  return { detailedAnalytics: detailed, maxDays: clampAnalyticsDays(365, detailed) };
}
