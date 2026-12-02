import { NextResponse } from "next/server";
import { authApi } from "@/lib/api";
import { guardApi } from "@/lib/host-guard";
import { planOf } from "@/lib/services/plans";
import { limitsFor } from "@/lib/user-limits";

export const dynamic = "force-dynamic";

/** Your plan: its name, how you pay, when it renews or ends, the limits you have now, and whether detailed analytics are included. */
export async function GET(req: Request) {
  { const blocked = await guardApi(); if (blocked) return blocked; }
  const a = await authApi(req);
  if ("res" in a) return a.res;
  const [p, lim] = await Promise.all([planOf(a.user.id), limitsFor(a.user.id)]);
  return NextResponse.json({ data: {
    plan: p?.plan.code ?? null, name: p?.plan.name ?? null, paid: !!p?.sub,
    interval: p?.sub?.billing_interval ?? null, status: p?.sub?.status ?? null,
    renews_or_ends_at: p?.sub?.current_period_end ? new Date(p.sub.current_period_end).toISOString() : null,
    cancels_at_period_end: !!p?.sub?.cancel_at_period_end,
    detailed_analytics: !p || p.admin || !!p.plan.features.detailed_analytics,
    ai_credits_per_month: p?.plan.ai_credits ?? null,
    limits: lim.values,
  } });
}
