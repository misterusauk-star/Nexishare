import { createHmac } from "node:crypto";
import { exec, queryOne } from "../db";
import { decrypt, encrypt } from "../crypto";
import { getSetting, setSettings } from "../settings";
import {
  INTERVALS, STRIPE_RECURRING, STRIPE_STATUS_ENDED, STRIPE_STATUS_PAID, isInterval, secretKeyLooksRight, stripeForm, verifyStripeSignature, webhookSecretLooksRight,
  type Interval, type Mode,
} from "../plans-rules.ts";
import { activeSubscription, forgetPlans, getPlan, listPlans, saveStripeIds, stripeMode, type PlanRow, type StripeIds } from "./plans";

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// ---- Settings ----

const keyName = (mode: Mode, what: "secret" | "webhook") => `stripe_${mode}_${what}`;

export async function stripeKey(mode: Mode, what: "secret" | "webhook"): Promise<string> {
  const v = await getSetting(keyName(mode, what));
  if (!v) return "";
  try { return decrypt(v); } catch { return ""; }
}

export async function stripeStatus(): Promise<{ mode: Mode; currency: string; test: { secret: boolean; webhook: boolean }; live: { secret: boolean; webhook: boolean } }> {
  const [mode, ts, tw, ls, lw, cur] = await Promise.all([stripeMode(), stripeKey("test", "secret"), stripeKey("test", "webhook"), stripeKey("live", "secret"), stripeKey("live", "webhook"), getSetting("billing_currency")]);
  return { mode, currency: /^[a-z]{3}$/.test(cur ?? "") ? (cur as string) : "usd", test: { secret: !!ts, webhook: !!tw }, live: { secret: !!ls, webhook: !!lw } };
}

/** Saves what the administrator typed. An empty box keeps the saved value. Returns field errors. */
export async function saveStripeSettings(i: { mode: Mode; currency: string; testSecret: string; testWebhook: string; liveSecret: string; liveWebhook: string }): Promise<Record<string, string>> {
  const errors: Record<string, string> = {};
  const rows: Record<string, string> = {};
  if (!/^[A-Za-z]{3}$/.test(i.currency)) errors.currency = "Use a 3-letter currency code such as usd.";
  if (i.testSecret) { if (!secretKeyLooksRight("test", i.testSecret)) errors.test_secret = "A test secret key starts with sk_test_ (or rk_test_)."; else rows[keyName("test", "secret")] = encrypt(i.testSecret); }
  if (i.liveSecret) { if (!secretKeyLooksRight("live", i.liveSecret)) errors.live_secret = "A live secret key starts with sk_live_ (or rk_live_)."; else rows[keyName("live", "secret")] = encrypt(i.liveSecret); }
  if (i.testWebhook) { if (!webhookSecretLooksRight(i.testWebhook)) errors.test_webhook = "A webhook signing secret starts with whsec_."; else rows[keyName("test", "webhook")] = encrypt(i.testWebhook); }
  if (i.liveWebhook) { if (!webhookSecretLooksRight(i.liveWebhook)) errors.live_webhook = "A webhook signing secret starts with whsec_."; else rows[keyName("live", "webhook")] = encrypt(i.liveWebhook); }
  if (Object.keys(errors).length) return errors;
  const have = async (m: Mode) => !!(rows[keyName(m, "secret")] || (await stripeKey(m, "secret")));
  if (i.mode === "live" && !(await have("live"))) return { mode: "Save the live secret key before switching to live." };
  if (i.mode === "test" && !(await have("test"))) return { mode: "Save the test secret key before using test mode." };
  rows.stripe_mode = i.mode;
  rows.billing_currency = i.currency.toLowerCase();
  await setSettings(rows);
  forgetPlans();
  return {};
}

// ---- API ----

export class StripeError extends Error {}

async function api(mode: Mode, method: "GET" | "POST", path: string, params?: Obj): Promise<Obj> {
  const key = await stripeKey(mode, "secret");
  if (!key) throw new StripeError(`The ${mode} Stripe key is not saved.`);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 25_000);
  try {
    const res = await fetch(`https://api.stripe.com/v1/${path}`, {
      method, signal: ctl.signal, redirect: "error",
      headers: { authorization: `Bearer ${key}`, ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
      body: method === "POST" && params ? stripeForm(params).join("&") : undefined,
    });
    const j = (await res.json().catch(() => ({}))) as Obj;
    if (!res.ok) throw new StripeError(typeof j?.error?.message === "string" ? `Stripe: ${j.error.message}` : `Stripe answered ${res.status}.`);
    return j;
  } catch (e) {
    if (e instanceof StripeError) throw e;
    throw new StripeError("Stripe could not be reached. Try again.");
  } finally { clearTimeout(timer); }
}

/** Checks the saved key by reading the account name. */
export async function testStripe(mode: Mode): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  try { const a = await api(mode, "GET", "account"); return { ok: true, name: String(a.settings?.dashboard?.display_name || a.business_profile?.name || a.id || "your account") }; }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Failed." }; }
}

/** Creates or updates the Stripe product and prices for every paid plan in this mode. A changed price makes a new Stripe price and archives the old one. */
export async function syncPlans(mode: Mode, currency: string): Promise<{ lines: string[]; failed: boolean }> {
  const lines: string[] = []; let failed = false;
  for (const p of await listPlans()) {
    if (p.is_free) continue;
    const have = p.stripe[mode] ?? {};
    const ids: StripeIds = { product: have.product, prices: { ...(have.prices ?? {}) } };
    try {
      if (!p.enabled || !Object.keys(p.prices).length) { lines.push(`${p.name}: skipped (off or no price).`); continue; }
      if (ids.product) await api(mode, "POST", `products/${ids.product}`, { name: p.name, description: p.description || undefined });
      else ids.product = String((await api(mode, "POST", "products", { name: p.name, description: p.description || undefined, metadata: { plan_code: p.code } })).id);
      for (const i of INTERVALS) {
        const cents = p.prices[i];
        const cur = ids.prices?.[i];
        if (!cents) { if (cur) { await api(mode, "POST", `prices/${cur.id}`, { active: false }).catch(() => undefined); delete ids.prices![i]; lines.push(`${p.name} ${i}: price removed.`); } continue; }
        if (cur && cur.cents === cents && cur.currency === currency) continue;
        const r = await api(mode, "POST", "prices", { product: ids.product, unit_amount: cents, currency, recurring: STRIPE_RECURRING[i], metadata: { plan_code: p.code, interval: i } });
        if (cur) await api(mode, "POST", `prices/${cur.id}`, { active: false }).catch(() => undefined);
        ids.prices![i] = { id: String(r.id), cents, currency };
        lines.push(`${p.name} ${i}: price ${cur ? "updated" : "created"}.`);
      }
      lines.push(`${p.name}: in sync.`);
    } catch (e) { failed = true; lines.push(`${p.name}: ${e instanceof Error ? e.message : "failed"}`); }
    await saveStripeIds(p.id, mode, ids);
  }
  return { lines, failed };
}

// ---- Customers, checkout, plan changes ----

async function customerFor(userId: number, email: string, mode: Mode): Promise<string> {
  const c = await queryOne<{ customer_id: string }>("SELECT customer_id FROM billing_customers WHERE user_id = ? AND mode = ?", [userId, mode]);
  if (c) return c.customer_id;
  const made = await api(mode, "POST", "customers", { email, metadata: { user_id: userId } });
  await exec("INSERT IGNORE INTO billing_customers (user_id, mode, customer_id) VALUES (?, ?, ?)", [userId, mode, String(made.id)]);
  return String(made.id);
}

function priceFor(plan: PlanRow, mode: Mode, interval: Interval): string | null {
  return plan.stripe[mode]?.prices?.[interval]?.id ?? null;
}

export async function startCheckout(user: { id: number; email: string }, planId: number, interval: string, appUrl: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const mode = await stripeMode();
  const plan = await getPlan(planId);
  if (!plan || plan.is_free || !plan.enabled || !isInterval(interval)) return { ok: false, error: "That plan is not available." };
  const price = priceFor(plan, mode, interval);
  if (!price) return { ok: false, error: "That plan is not ready for payment yet. The administrator needs to sync plans with Stripe." };
  if (await activeSubscription(user.id)) return { ok: false, error: "You already have a paid plan. Use Switch to change it." };
  try {
    const customer = await customerFor(user.id, user.email, mode);
    const s = await api(mode, "POST", "checkout/sessions", {
      mode: "subscription", customer, client_reference_id: String(user.id),
      line_items: [{ price, quantity: 1 }],
      success_url: `${appUrl}/dashboard/billing?paid=1`, cancel_url: `${appUrl}/dashboard/billing?canceled=1`,
      metadata: { user_id: user.id, plan_id: plan.id, interval },
      subscription_data: { metadata: { user_id: user.id, plan_id: plan.id, interval } },
    });
    return typeof s.url === "string" ? { ok: true, url: s.url } : { ok: false, error: "Stripe did not return a payment page." };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Could not start the payment." }; }
}

/** Move an active subscription to another plan or interval. Stripe prorates the difference. */
export async function changePlan(userId: number, planId: number, interval: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const mode = await stripeMode();
  const sub = await activeSubscription(userId);
  const plan = await getPlan(planId);
  if (!sub) return { ok: false, error: "You have no paid plan to change." };
  if (!plan || plan.is_free || !plan.enabled || !isInterval(interval)) return { ok: false, error: "That plan is not available." };
  const price = priceFor(plan, mode, interval);
  if (!price) return { ok: false, error: "That plan is not ready for payment yet." };
  try {
    const cur = await api(mode, "GET", `subscriptions/${sub.stripe_subscription_id}`);
    const item = cur.items?.data?.[0]?.id;
    if (!item) return { ok: false, error: "Stripe did not return the subscription item." };
    const updated = await api(mode, "POST", `subscriptions/${sub.stripe_subscription_id}`, {
      items: [{ id: item, price }], proration_behavior: "create_prorations", cancel_at_period_end: "false",
      metadata: { user_id: userId, plan_id: plan.id, interval },
    });
    await applySubscription(mode, updated);
    return { ok: true };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Could not change the plan." }; }
}

export async function setCancelAtPeriodEnd(userId: number, on: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const mode = await stripeMode();
  const sub = await activeSubscription(userId);
  if (!sub) return { ok: false, error: "You have no paid plan." };
  try { await applySubscription(mode, await api(mode, "POST", `subscriptions/${sub.stripe_subscription_id}`, { cancel_at_period_end: on ? "true" : "false" })); return { ok: true }; }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Could not update the plan." }; }
}

/** Stripe's page for cards and invoices. */
export async function portalUrl(userId: number, appUrl: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const mode = await stripeMode();
  const c = await queryOne<{ customer_id: string }>("SELECT customer_id FROM billing_customers WHERE user_id = ? AND mode = ?", [userId, mode]);
  if (!c) return { ok: false, error: "You have no payment history yet." };
  try { const s = await api(mode, "POST", "billing_portal/sessions", { customer: c.customer_id, return_url: `${appUrl}/dashboard/billing` }); return { ok: true, url: String(s.url) }; }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Could not open the billing page." }; }
}

// ---- Webhook ----

const hmacHex = (data: string, secret: string) => createHmac("sha256", secret).update(data).digest("hex");

/** True when the request was signed with the webhook secret of this mode. Each mode has its own address, so the two never mix. */
export async function verifyWebhook(mode: Mode, payload: string, header: string): Promise<boolean> {
  const sec = await stripeKey(mode, "webhook");
  return !!sec && verifyStripeSignature(payload, header, sec, Math.floor(Date.now() / 1000), hmacHex);
}

export interface ModeSetup { secret: boolean; webhook: boolean; synced: boolean; lastEvent: Date | null }
/** What is done for one mode, for the setup page. */
export async function setupState(mode: Mode): Promise<ModeSetup> {
  const [secret, webhook, plans] = await Promise.all([stripeKey(mode, "secret"), stripeKey(mode, "webhook"), listPlans().catch(() => [] as PlanRow[])]);
  const sellable = plans.filter((p) => !p.is_free && p.enabled && Object.keys(p.prices).length);
  const synced = sellable.length > 0 && sellable.every((p) => INTERVALS.every((i) => !p.prices[i] || !!p.stripe[mode]?.prices?.[i]));
  const last = await queryOne<{ at: Date }>("SELECT MAX(created_at) AS at FROM billing_events WHERE mode = ?", [mode]).catch(() => null);
  return { secret: !!secret, webhook: !!webhook, synced, lastEvent: last?.at ?? null };
}

function periodEnd(sub: Obj): Date | null {
  const t = Number(sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end);
  return Number.isFinite(t) && t > 0 ? new Date(t * 1000) : null;
}

/** Writes a Stripe subscription into our table. Returns the account it belongs to, or null if it could not be matched. */
export async function applySubscription(mode: Mode, sub: Obj): Promise<number | null> {
  const customer = String(typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? "");
  let userId = Number(sub.metadata?.user_id);
  if (!Number.isInteger(userId) || userId <= 0) {
    const c = await queryOne<{ user_id: number }>("SELECT user_id FROM billing_customers WHERE mode = ? AND customer_id = ?", [mode, customer]);
    userId = c ? Number(c.user_id) : 0;
  }
  if (!userId) return null;
  const priceId = String(sub.items?.data?.[0]?.price?.id ?? "");
  let planId = 0; let interval: Interval | null = null;
  for (const p of await listPlans()) for (const i of INTERVALS) if (priceId && p.stripe[mode]?.prices?.[i]?.id === priceId) { planId = p.id; interval = i; }
  if (!planId && Number(sub.metadata?.plan_id) > 0 && isInterval(sub.metadata?.interval)) { planId = Number(sub.metadata.plan_id); interval = sub.metadata.interval; }
  if (!planId || !interval) return null;
  const status = String(sub.status ?? "");
  const id = String(sub.id);
  const existing = await queryOne<{ stripe_subscription_id: string }>("SELECT stripe_subscription_id FROM subscriptions WHERE user_id = ? AND mode = ?", [userId, mode]);
  // An old subscription ending must not wipe a newer one the account has since started.
  if (existing && existing.stripe_subscription_id !== id && STRIPE_STATUS_ENDED.has(status)) return userId;
  await exec(
    "INSERT INTO subscriptions (user_id, mode, plan_id, billing_interval, status, stripe_subscription_id, current_period_end, cancel_at_period_end) VALUES (?, ?, ?, ?, ?, ?, ?, ?) " +
    "ON DUPLICATE KEY UPDATE plan_id = VALUES(plan_id), billing_interval = VALUES(billing_interval), status = VALUES(status), stripe_subscription_id = VALUES(stripe_subscription_id), current_period_end = VALUES(current_period_end), cancel_at_period_end = VALUES(cancel_at_period_end), updated_at = CURRENT_TIMESTAMP",
    [userId, mode, planId, interval, status, id, periodEnd(sub), sub.cancel_at_period_end ? 1 : 0],
  );
  if (customer) await exec("INSERT IGNORE INTO billing_customers (user_id, mode, customer_id) VALUES (?, ?, ?)", [userId, mode, customer]);
  forgetPlans(userId);
  return userId;
}

/** Handles one verified event. Safe to receive twice. */
export async function handleEvent(mode: Mode, ev: Obj): Promise<void> {
  const eid = String(ev.id ?? "");
  if (!eid) return;
  if (await queryOne("SELECT event_id FROM billing_events WHERE event_id = ?", [eid])) return;
  const o = ev.data?.object as Obj | undefined;
  if (o) {
    switch (ev.type) {
      case "checkout.session.completed":
        if (o.mode === "subscription" && o.subscription) await applySubscription(mode, await api(mode, "GET", `subscriptions/${String(o.subscription)}`));
        break;
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await applySubscription(mode, o);
        break;
      default: break; // invoice.payment_failed and the rest: Stripe retries and then ends the subscription, which arrives as an update above.
    }
  }
  await exec("INSERT IGNORE INTO billing_events (event_id, type, mode) VALUES (?, ?, ?)", [eid, String(ev.type ?? "").slice(0, 80), mode]);
}

export { STRIPE_STATUS_PAID };
