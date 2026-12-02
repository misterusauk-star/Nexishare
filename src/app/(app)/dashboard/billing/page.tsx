import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { INTERVALS, INTERVAL_LABELS, INTERVAL_PER, formatPrice, isInterval, perMonth, type Interval } from "@/lib/plans-rules.ts";
import { activeSubscription, listPlans, planOf, type PlanRow } from "@/lib/services/plans";
import { stripeStatus } from "@/lib/services/stripe";
import { limitsFor } from "@/lib/user-limits";
import { siteLimits } from "@/lib/user-limits";
import { DEFAULT_LIMITS } from "@/lib/limits";
import { cancelPlanAction, checkoutAction, portalAction, switchPlanAction } from "@/app/actions/billing";

export const metadata = { title: "Plan and billing" };
export const dynamic = "force-dynamic";

const n = (v: number) => v.toLocaleString("en-US");

export default async function BillingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  let plans: PlanRow[] = [];
  try { plans = await listPlans(); } catch { /* migration 023 not run */ }
  if (!plans.length) return (<><div className="page-head"><div><h1>Plan and billing</h1></div></div><div className="notice warn">Plans are not set up yet. The administrator needs to run the database updates.</div></>);
  const [st, mine, sub, site, lim] = await Promise.all([stripeStatus(), planOf(user.id), activeSubscription(user.id), siteLimits(), limitsFor(user.id)]);
  const interval: Interval = isInterval(sp.interval) ? sp.interval : "month";
  const current = mine?.plan ?? plans.find((p) => p.is_free)!;
  const open = st[st.mode].secret;
  const lines = (p: PlanRow) => [
    `${n(p.ai_credits)} AI credits a month`,
    `${n(p.limits.max_links ?? site.max_links ?? DEFAULT_LIMITS.max_links)} links`,
    `API: ${n(p.limits.api_per_minute ?? site.api_per_minute ?? DEFAULT_LIMITS.api_per_minute)} a minute, ${n(p.limits.api_per_day ?? site.api_per_day ?? DEFAULT_LIMITS.api_per_day)} a day, ${n(p.limits.max_api_keys ?? site.max_api_keys ?? DEFAULT_LIMITS.max_api_keys)} key${(p.limits.max_api_keys ?? 2) === 1 ? "" : "s"}`,
    p.features.detailed_analytics ? "Detailed analytics and CSV export" : "Basic analytics (7 days, top links)",
  ];
  return (
    <>
      <div className="page-head"><div><h1>Plan and billing</h1><p>Your plan sets your limits, your AI credits and your analytics. Pay monthly, every 6 months or yearly.</p></div></div>
      {sp.paid && <div className="notice good">Thank you. Your plan is being updated and shows here within a few seconds. Reload if it still says Free.</div>}
      {sp.changed && <div className="notice good">Saved.</div>}
      {sp.canceled && <div className="notice">The payment was not completed. Nothing was charged.</div>}
      {sp.error && <div className="notice bad" role="alert">{sp.error}</div>}
      {st.mode === "test" && open && <div className="notice warn">Payments are in test mode. No real money moves. Use Stripe&apos;s test card 4242 4242 4242 4242.</div>}

      <section className="panel" style={{ marginBottom: 32 }}>
        <h2 className="section-title">Your plan</h2>
        <p><strong>{current.name}</strong> {sub ? <span className={`badge ${sub.status === "past_due" ? "warn" : "good"}`}>{sub.status === "past_due" ? "Payment late" : "Active"}</span> : null}</p>
        {sub && (
          <p className="small muted">
            Billed {INTERVAL_LABELS[sub.billing_interval].toLowerCase()}. {sub.cancel_at_period_end ? "Ends" : "Renews"} on {sub.current_period_end ? new Date(sub.current_period_end).toISOString().slice(0, 10) : "the next period"} (UTC).
            {sub.cancel_at_period_end ? " After that you are on Free." : ""} {sub.status === "past_due" ? "Update your card: if Stripe cannot collect, you go back to Free." : ""}
          </p>
        )}
        <p className="small muted">Now: {n(lim.values.max_links)} links, API {n(lim.values.api_per_minute)} a minute and {n(lim.values.api_per_day)} a day, {n(lim.values.max_api_keys)} key{lim.values.max_api_keys === 1 ? "" : "s"}.</p>
        {sub && (
          <div className="row">
            <form action={portalAction}><button className="btn btn-sm">Card and invoices</button></form>
            <form action={cancelPlanAction}><input type="hidden" name="on" value={sub.cancel_at_period_end ? "0" : "1"} /><button className="btn btn-sm">{sub.cancel_at_period_end ? "Keep my plan" : "Cancel at the end of the period"}</button></form>
          </div>
        )}
      </section>

      <div className="row" style={{ justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap" }}>
        <h2 className="section-title" style={{ margin: 0 }}>Plans</h2>
        <nav className="seg" aria-label="Billing period">
          {INTERVALS.map((i) => <Link key={i} href={`?interval=${i}`} aria-current={i === interval ? "true" : undefined}>{INTERVAL_LABELS[i]}</Link>)}
        </nav>
      </div>
      {!open && <div className="notice warn">Paid plans are not open yet. The administrator is still setting up payments.</div>}
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th>Plan</th><th>Price</th><th>Includes</th><th /></tr></thead>
          <tbody>
            {plans.filter((p) => p.is_free || p.enabled).map((p) => {
              const cents = p.prices[interval];
              const ready = !!p.stripe[st.mode]?.prices?.[interval];
              const isCurrent = p.id === current.id && (p.is_free || sub?.billing_interval === interval);
              return (
                <tr key={p.id}>
                  <td><strong>{p.name}</strong><br /><span className="small muted">{p.description}</span></td>
                  <td className="num">{p.is_free ? "Free" : cents ? <>{formatPrice(cents, st.currency)} <span className="small muted">/ {INTERVAL_PER[interval]}</span>{interval !== "month" && <><br /><span className="small muted">{formatPrice(perMonth(cents, interval), st.currency)} a month</span></>}</> : <span className="muted">Not offered</span>}</td>
                  <td><ul className="small" style={{ margin: 0, paddingLeft: 16 }}>{lines(p).map((l) => <li key={l}>{l}</li>)}</ul></td>
                  <td style={{ textAlign: "right" }}>
                    {isCurrent ? <span className="badge good">Current</span> : p.is_free ? (sub ? <span className="small muted">Cancel to return</span> : null) : !cents || !open || !ready ? <span className="small muted">{open ? "Not available" : ""}</span> : (
                      <form action={sub ? switchPlanAction : checkoutAction}>
                        <input type="hidden" name="plan" value={p.id} /><input type="hidden" name="interval" value={interval} />
                        <button className="btn btn-sm btn-primary">{sub ? "Switch" : "Choose"}</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="small muted" style={{ marginTop: 16 }}>Payments are handled by Stripe. We never see your card. If a paid plan ends or a payment fails for good, your account returns to Free: your data stays, you just cannot add more than the Free limits allow.</p>
    </>
  );
}
