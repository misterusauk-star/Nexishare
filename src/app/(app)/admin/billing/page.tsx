import { headers } from "next/headers";
import Link from "next/link";
import { ActionForm, CopyButton, Field } from "@/components/client";
import { stripeStatus } from "@/lib/services/stripe";
import { listPlans, type PlanRow } from "@/lib/services/plans";
import { query } from "@/lib/db";
import { INTERVALS } from "@/lib/plans-rules.ts";
import { saveStripeAction, syncPlansAction } from "@/app/actions/billing-admin";

export const metadata = { title: "Billing" };
export const dynamic = "force-dynamic";

interface SubLine { email: string; username: string | null; plan: string; mode: string; billing_interval: string; status: string; current_period_end: Date | null; cancel_at_period_end: number }

export default async function BillingAdmin() {
  const st = await stripeStatus();
  let plans: PlanRow[] = []; let subs: SubLine[] = []; let needs = false;
  try {
    plans = await listPlans();
    subs = await query<SubLine>("SELECT u.email, u.username, p.name AS plan, s.mode, s.billing_interval, s.status, s.current_period_end, s.cancel_at_period_end FROM subscriptions s JOIN users u ON u.id = s.user_id JOIN plans p ON p.id = s.plan_id ORDER BY s.updated_at DESC LIMIT 30");
  } catch { needs = true; }
  const base = (process.env.APP_URL || `https://${(await headers()).get("host") ?? "your-site"}`).replace(/\/+$/, "");
  const ready = (m: "test" | "live") => st[m].secret && st[m].webhook;
  return (
    <>
      <div className="page-head"><div><h1>Billing</h1><p>Connect Stripe so people can pay for plans. Sandbox (test) and production (live) are kept apart. New here? Start with the <Link href="/admin/billing/setup">setup steps</Link>.</p></div></div>
      {needs && <div className="notice warn">Billing needs a database update (migration 023). Press Run database updates in Admin &gt; Domains.</div>}
      <div className={`notice ${st.mode === "live" ? "good" : "warn"}`}>Mode now: <strong>{st.mode === "live" ? "Live (real payments)" : "Test (no real money)"}</strong>. {ready(st.mode) ? "Keys and webhook are saved." : "Save the secret key and the webhook secret for this mode."}</div>
      <div className="cols" style={{ alignItems: "start" }}>
        <section className="panel">
          <h2 className="section-title">Stripe keys</h2>
          <p className="small muted">In Stripe: Developers &gt; API keys for the secret key, and Developers &gt; Webhooks &gt; Add endpoint for the signing secret. Keys are stored encrypted and never shown again. Leave a box empty to keep what is saved.</p>
          <ActionForm action={saveStripeAction} submit="Save and test" pendingLabel="Saving...">
            <div className="field">
              <label htmlFor="f-mode">Mode</label>
              <select id="f-mode" name="mode" className="input" defaultValue={st.mode}>
                <option value="test">Test (no real money)</option>
                <option value="live">Live (real payments)</option>
              </select>
            </div>
            <Field label="Currency" name="currency" defaultValue={st.currency} maxLength={3} hint="A 3-letter code such as usd. Changing it needs another Sync." />
            <Field label={`Test secret key${st.test.secret ? " (saved)" : ""}`} name="test_secret" type="password" autoComplete="off" placeholder="sk_test_..." />
            <Field label={`Test webhook secret${st.test.webhook ? " (saved)" : ""}`} name="test_webhook" type="password" autoComplete="off" placeholder="whsec_..." />
            <Field label={`Live secret key${st.live.secret ? " (saved)" : ""}`} name="live_secret" type="password" autoComplete="off" placeholder="sk_live_..." />
            <Field label={`Live webhook secret${st.live.webhook ? " (saved)" : ""}`} name="live_webhook" type="password" autoComplete="off" placeholder="whsec_..." />
          </ActionForm>
        </section>
        <div className="stack">
          <section className="panel">
            <h2 className="section-title">Webhook addresses</h2>
            <p className="small muted">Sandbox and production each get their own address and their own signing secret. Follow the <Link href="/admin/billing/setup">setup steps</Link> to add them in Stripe.</p>
            <div className="stack-sm">
              <div><span className="small muted">Sandbox (test)</span><div className="row"><span className="mono small" style={{ overflowWrap: "anywhere" }}>{base}/api/stripe/webhook/test</span><CopyButton value={`${base}/api/stripe/webhook/test`} /></div></div>
              <div><span className="small muted">Production (live)</span><div className="row"><span className="mono small" style={{ overflowWrap: "anywhere" }}>{base}/api/stripe/webhook/live</span><CopyButton value={`${base}/api/stripe/webhook/live`} /></div></div>
            </div>
          </section>
          <section className="panel">
            <h2 className="section-title">Sync plans with Stripe</h2>
            <p className="small muted">Creates the products and the monthly, 6-month and yearly prices in Stripe for the mode above. Run it after saving keys and after any price change. Old prices are archived, not deleted.</p>
            <ActionForm action={syncPlansAction} submit={`Sync with Stripe (${st.mode})`} pendingLabel="Syncing...">
              <></>
            </ActionForm>
            <ul className="small muted">
              {plans.filter((p) => !p.is_free).map((p) => (
                <li key={p.id}>{p.name}: {INTERVALS.map((i) => `${i === "six_months" ? "6 months" : i} ${p.stripe[st.mode]?.prices?.[i] ? "ready" : p.prices[i] ? "not synced" : "no price"}`).join(", ")}</li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      <section style={{ marginTop: 32 }}>
        <div className="section-title"><h2>Recent subscriptions</h2></div>
        {subs.length === 0 ? <div className="empty"><h3>No subscriptions yet</h3><p>They appear here after the first payment.</p></div> : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Account</th><th>Plan</th><th>Billing</th><th>Status</th><th>Renews or ends (UTC)</th><th>Mode</th></tr></thead>
              <tbody>
                {subs.map((s, i) => (
                  <tr key={i}>
                    <td className="dest" title={s.email}>{s.username ?? s.email}</td><td>{s.plan}</td><td>{s.billing_interval.replace("_", " ")}</td>
                    <td><span className={`badge ${s.status === "active" || s.status === "trialing" ? "good" : s.status === "past_due" ? "warn" : ""}`}>{s.status.replace("_", " ")}</span>{s.cancel_at_period_end ? " cancels" : ""}</td>
                    <td>{s.current_period_end ? new Date(s.current_period_end).toISOString().slice(0, 10) : ""}</td><td>{s.mode}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
