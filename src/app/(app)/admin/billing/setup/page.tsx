import Link from "next/link";
import { headers } from "next/headers";
import { CopyButton } from "@/components/client";
import { setupState, stripeStatus, type ModeSetup } from "@/lib/services/stripe";
import type { Mode } from "@/lib/plans-rules.ts";

export const metadata = { title: "Stripe setup" };
export const dynamic = "force-dynamic";

const EVENTS = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"];

function Step({ done, title, children }: { done?: boolean; title: string; children: React.ReactNode }) {
  return (
    <li style={{ marginBottom: 16 }}>
      <strong>{title}</strong> {done === undefined ? null : done ? <span className="badge good">Done</span> : <span className="badge">To do</span>}
      <div className="small" style={{ marginTop: 4 }}>{children}</div>
    </li>
  );
}

function ModeGuide({ mode, s, base, active }: { mode: Mode; s: ModeSetup; base: string; active: boolean }) {
  const test = mode === "test";
  const url = `${base}/api/stripe/webhook/${mode}`;
  return (
    <section className="panel" id={test ? "sandbox" : "production"}>
      <h2 className="section-title">{test ? "Sandbox (test): no real money" : "Production (live): real payments"} {active ? <span className="badge good">Site is in this mode</span> : null}</h2>
      <ol style={{ listStyle: "none", padding: 0, margin: 0 }}>
        <Step done={s.secret} title="1. Copy the secret key">
          {test
            ? <>In the Stripe dashboard, open your <strong>Sandbox</strong> (account menu at the top left &gt; Sandboxes; create one if you have none). Go to <strong>Developers &gt; API keys</strong> and reveal the <strong>Secret key</strong>. It starts with <span className="mono">sk_test_</span>.</>
            : <>Finish Stripe&apos;s account activation first (business details and bank account). Then, outside the sandbox, go to <strong>Developers &gt; API keys</strong> and reveal the <strong>Secret key</strong>. It starts with <span className="mono">sk_live_</span>.</>}
          {" "}Paste it in <Link href="/admin/billing">Billing</Link> as the {test ? "Test" : "Live"} secret key. For more safety you can create a restricted key (<span className="mono">rk_</span>) that can write Products, Prices, Customers, Checkout Sessions, Subscriptions and Billing portal sessions.
        </Step>
        <Step done={s.webhook} title="2. Add the webhook">
          In the same Stripe {test ? "sandbox" : "account"}: <strong>Developers &gt; Webhooks &gt; Add endpoint</strong>. Use this address:
          <div className="row" style={{ margin: "8px 0" }}><span className="mono" style={{ overflowWrap: "anywhere" }}>{url}</span><CopyButton value={url} /></div>
          Select these events:
          <ul>{EVENTS.map((e) => <li key={e} className="mono">{e}</li>)}</ul>
          Save, open the endpoint and reveal the <strong>Signing secret</strong> (<span className="mono">whsec_...</span>). Paste it in Billing as the {test ? "Test" : "Live"} webhook secret. Do not reuse the other mode&apos;s secret: each address has its own.
        </Step>
        <Step title="3. Turn on the customer portal">
          <strong>Settings &gt; Billing &gt; Customer portal</strong> (in {test ? "the sandbox" : "live mode"}) &gt; Activate. This is the page people open from Card and invoices. Plan changes and cancelling are done inside this site, so you can leave those off in the portal.
        </Step>
        <Step done={s.secret && s.webhook && active} title={`4. Switch the site to ${test ? "Test" : "Live"} mode`}>
          In <Link href="/admin/billing">Billing</Link> choose Mode: {test ? "Test" : "Live"} and press Save and test. A green message names your Stripe account. {test ? "" : "Only do this when you are ready to take real payments."}
        </Step>
        <Step done={s.synced} title="5. Sync the plans">
          Press <strong>Sync with Stripe</strong> in Billing. It creates the products and the monthly, 6-month and yearly prices for this mode. Run it again after any price change.
        </Step>
        <Step done={!!s.lastEvent} title={test ? "6. Try a payment" : "6. Try a real payment"}>
          {test
            ? <>Open <Link href="/dashboard/billing">Plan and billing</Link>, choose a paid plan and pay with the test card <span className="mono">4242 4242 4242 4242</span>, any future date and any CVC. Your plan should change within seconds.</>
            : <>Buy the cheapest plan with a real card, check that the plan changes, then refund it in Stripe and cancel in Plan and billing.</>}
          {" "}{s.lastEvent ? <>Last event received from Stripe: {new Date(s.lastEvent).toISOString().slice(0, 16).replace("T", " ")} UTC.</> : "No event has reached this site yet. If you paid and nothing changed, check the webhook address and secret in step 2."}
        </Step>
      </ol>
    </section>
  );
}

export default async function SetupPage() {
  const st = await stripeStatus();
  const [test, live] = await Promise.all([setupState("test").catch(() => ({ secret: false, webhook: false, synced: false, lastEvent: null })), setupState("live").catch(() => ({ secret: false, webhook: false, synced: false, lastEvent: null }))]);
  const base = (process.env.APP_URL || `https://${(await headers()).get("host") ?? "your-site"}`).replace(/\/+$/, "");
  return (
    <>
      <div className="page-head"><div><h1>Stripe setup</h1><p>Do the sandbox first, try a test payment, then repeat for production. The two are separate in Stripe, so they have separate keys, webhook addresses, products and subscribers.</p></div></div>
      <div className="notice">Stripe sometimes renames menus. If a name below differs, look for the same thing: API keys, Webhooks, Customer portal.</div>
      <div className="stack" style={{ marginTop: 16 }}>
        <ModeGuide mode="test" s={test} base={base} active={st.mode === "test"} />
        <ModeGuide mode="live" s={live} base={base} active={st.mode === "live"} />
        <section className="panel">
          <h2 className="section-title">Good to know</h2>
          <ul className="small">
            <li>Switching the mode on the Billing page changes which keys are used. Subscriptions made in the sandbox do not count in production, and the other way round.</li>
            <li>If a payment fails for good or a plan is cancelled, the account goes back to Free. Its data stays.</li>
            <li>Changing a price makes a new Stripe price. People who already pay keep their old price until they switch plans.</li>
            <li>Your Stripe keys are stored encrypted here and are never shown again.</li>
          </ul>
        </section>
      </div>
    </>
  );
}
