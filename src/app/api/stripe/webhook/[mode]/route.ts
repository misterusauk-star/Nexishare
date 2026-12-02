import { NextResponse } from "next/server";
import { guardApi } from "@/lib/host-guard";
import { isMode } from "@/lib/plans-rules.ts";
import { handleEvent, verifyWebhook } from "@/lib/services/stripe";

export const dynamic = "force-dynamic";

/** Stripe calls /api/stripe/webhook/test from the sandbox and /api/stripe/webhook/live from production. The raw body is checked against that mode's signing secret first. */
export async function POST(req: Request, ctx: { params: Promise<{ mode: string }> }) {
  { const blocked = await guardApi(); if (blocked) return blocked; }
  const { mode } = await ctx.params;
  if (!isMode(mode)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const len = Number(req.headers.get("content-length") || 0);
  if (len > 1_000_000) return NextResponse.json({ error: "Too large." }, { status: 413 });
  const payload = await req.text();
  if (!(await verifyWebhook(mode, payload, req.headers.get("stripe-signature") ?? ""))) return NextResponse.json({ error: "Bad signature." }, { status: 400 });
  try {
    await handleEvent(mode, JSON.parse(payload));
  } catch {
    // 500 makes Stripe send the event again later.
    return NextResponse.json({ error: "Could not process the event." }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
