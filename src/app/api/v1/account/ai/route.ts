import { NextResponse } from "next/server";
import { authApi } from "@/lib/api";
import { guardApi } from "@/lib/host-guard";
import { assistantState } from "@/lib/services/ai";

export const dynamic = "force-dynamic";

/** Your AI assistant credits. `credits` is null for administrator accounts, which are not charged. */
export async function GET(req: Request) {
  { const blocked = await guardApi(); if (blocked) return blocked; }
  const a = await authApi(req);
  if ("res" in a) return a.res;
  const s = await assistantState({ id: a.user.id, role: a.user.role });
  return NextResponse.json({ data: { available: s.ready, credits: s.credits, credits_per_message: s.agent?.cost ?? null, agent: s.agent?.name ?? null } });
}
