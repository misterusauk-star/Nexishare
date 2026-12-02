import Link from "next/link";
import { DEFAULT_LIMITS, LIMIT_KEYS, LIMIT_LABELS } from "@/lib/limits";
import { FEATURE_KEYS, FEATURE_LABELS, INTERVALS, INTERVAL_LABELS, formatPrice, perMonth } from "@/lib/plans-rules.ts";
import { ActionForm, Field } from "@/components/client";
import { listPlans, type PlanRow } from "@/lib/services/plans";
import { stripeStatus } from "@/lib/services/stripe";
import { savePlanAction } from "@/app/actions/billing-admin";

export const metadata = { title: "Plans" };
export const dynamic = "force-dynamic";

function PlanForm({ p, currency }: { p: PlanRow; currency: string }) {
  return (
    <ActionForm action={savePlanAction.bind(null, p.id, p.is_free)} submit="Save plan" pendingLabel="Saving...">
      <Field label="Name" name="name" defaultValue={p.name} maxLength={40} required />
      <Field label="One-line description" name="description" defaultValue={p.description} maxLength={160} />
      <Field label="AI credits each month" name="credits" type="number" min={0} max={1000000} inputMode="numeric" defaultValue={p.ai_credits} hint="The balance is set to this amount at the start of every month (UTC)." />
      {FEATURE_KEYS.map((f) => (
        <label key={f} className="check"><input type="checkbox" name={`feature_${f}`} defaultChecked={!!p.features[f]} /> {FEATURE_LABELS[f]}</label>
      ))}
      {!p.is_free && (
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="small">Prices ({currency.toUpperCase()}, per billing period)</legend>
          <div className="grid2">
            {INTERVALS.map((i) => (
              <Field key={i} label={INTERVAL_LABELS[i]} name={`price_${i}`} inputMode="decimal" defaultValue={p.prices[i] ? (p.prices[i]! / 100).toFixed(2).replace(/\.00$/, "") : ""} placeholder="12" hint={p.prices[i] && i !== "month" ? `${formatPrice(perMonth(p.prices[i]!, i), currency)} a month` : undefined} />
            ))}
          </div>
        </fieldset>
      )}
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small">Limits (empty = the site-wide limit from Security)</legend>
        <div className="grid2">
          {LIMIT_KEYS.map((k) => <Field key={k} label={LIMIT_LABELS[k]} name={`limit_${k}`} inputMode="numeric" defaultValue={p.limits[k] ?? ""} placeholder={`Default ${DEFAULT_LIMITS[k]}`} />)}
        </div>
      </fieldset>
      {!p.is_free && <label className="check"><input type="checkbox" name="enabled" defaultChecked={p.enabled} /> Plan is on sale</label>}
    </ActionForm>
  );
}

export default async function PlansPage() {
  let plans: PlanRow[] = []; let needs = false;
  try { plans = await listPlans(); } catch { needs = true; }
  const st = await stripeStatus().catch(() => null);
  const currency = st?.currency ?? "usd";
  return (
    <>
      <div className="page-head"><div><h1>Plans</h1><p>One free plan and up to three paid plans. Each sets the limits, the monthly AI credits and whether detailed analytics are included. Free keeps the API on, with strict limits.</p></div></div>
      {needs && <div className="notice warn">Plans need a database update (migration 023). Press Run database updates in Admin &gt; Domains, then come back.</div>}
      <p className="small muted">A limit set on one account (Admin &gt; Users) wins over its plan; a plan wins over the site-wide limits in <Link href="/admin/security">Security</Link>. After you change a price, open <Link href="/admin/billing">Billing</Link> and press Sync with Stripe. People who already pay keep their current price until they switch.</p>
      <div className="stack">
        {plans.map((p) => (
          <details key={p.id} className="utm" open={false}>
            <summary className="small link-like">
              {p.name} {p.is_free ? <span className="badge">Free plan</span> : p.enabled ? <span className="badge good">On sale</span> : <span className="badge warn">Off</span>}{" "}
              <span className="muted">{p.is_free ? "no price" : INTERVALS.filter((i) => p.prices[i]).map((i) => `${formatPrice(p.prices[i]!, currency)} ${INTERVAL_LABELS[i].toLowerCase()}`).join(", ") || "no price yet"}</span>
            </summary>
            <PlanForm p={p} currency={currency} />
          </details>
        ))}
      </div>
    </>
  );
}
