"use server";

import { revalidatePath } from "next/cache";
import { audit, requireAdmin } from "@/lib/auth";
import { isMode, parsePlanInput } from "@/lib/plans-rules.ts";
import { savePlan } from "@/lib/services/plans";
import { saveStripeSettings, stripeStatus, syncPlans, testStripe } from "@/lib/services/stripe";
import type { FormState } from "@/components/client";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function savePlanAction(id: number, free: boolean, _: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const p = parsePlanInput(Object.fromEntries(fd.entries()), free);
  if (!p.ok) return { errors: p.errors };
  try {
    if (!(await savePlan(id, p.value))) return { errors: { form: "Plan not found." } };
  } catch { return { errors: { form: "Could not save. Run the database updates in Admin > Domains first." } }; }
  await audit(me.id, "plan.update", String(id), { name: p.value.name });
  revalidatePath("/admin/plans");
  return { ok: true, message: free ? "Saved." : "Saved. Press Sync with Stripe in Admin > Billing so new prices can be charged." };
}

export async function saveStripeAction(_: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const mode = s(fd, "mode");
  if (!isMode(mode)) return { errors: { mode: "Choose test or live." } };
  let errors: Record<string, string> = {};
  try {
    errors = await saveStripeSettings({ mode, currency: s(fd, "currency") || "usd", testSecret: s(fd, "test_secret"), testWebhook: s(fd, "test_webhook"), liveSecret: s(fd, "live_secret"), liveWebhook: s(fd, "live_webhook") });
  } catch { return { errors: { form: "Could not save. Try again." } }; }
  if (Object.keys(errors).length) return { errors };
  await audit(me.id, "billing.settings", undefined, { mode });
  revalidatePath("/admin/billing");
  const t = await testStripe(mode);
  return t.ok
    ? { ok: true, message: `Saved. ${mode === "live" ? "LIVE mode: real payments." : "Test mode: no real money."} Connected to Stripe account: ${t.name}.` }
    : { ok: true, warn: true, message: `Saved, but Stripe did not accept the ${mode} key: ${t.error}` };
}

export async function syncPlansAction(_: FormState): Promise<FormState> {
  const me = await requireAdmin();
  const st = await stripeStatus();
  const r = await syncPlans(st.mode, st.currency);
  await audit(me.id, "billing.sync", undefined, { mode: st.mode, failed: r.failed });
  revalidatePath("/admin/billing");
  revalidatePath("/admin/plans");
  return { ok: !r.failed, warn: r.failed, message: `${st.mode === "live" ? "Live" : "Test"} mode. ${r.lines.join(" ")}` };
}
