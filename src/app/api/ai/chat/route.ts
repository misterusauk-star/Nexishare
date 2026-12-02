import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { guardApi } from "@/lib/host-guard";
import { sameOrigin } from "@/lib/request";
import { chat } from "@/lib/services/ai";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** One turn of the in-app assistant: `{ "message": "...", "chat_id": 12 }`. Browser session only. */
export async function POST(req: Request) {
  { const blocked = await guardApi(); if (blocked) return blocked; }
  if (!sameOrigin(req, process.env.APP_URL || "http://localhost:3000")) return NextResponse.json({ error: "Bad origin." }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const len = Number(req.headers.get("content-length") || 0);
  if (len > 200_000) return NextResponse.json({ error: "That message is too large." }, { status: 413 });
  let body: Record<string, unknown> | null = null;
  try { body = (await req.json()) as Record<string, unknown>; } catch { /* handled below */ }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send a JSON object." }, { status: 400 });
  const agentId = Number(body.agent_id);
  const chatId = Number(body.chat_id);
  const r = await chat(user, { agentId: Number.isInteger(agentId) && agentId > 0 ? agentId : undefined, chatId: Number.isInteger(chatId) && chatId > 0 ? chatId : undefined, history: body.history, message: body.message }, new URL(req.url).origin);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ reply: r.reply, actions: r.actions, credits: r.credits, agent: r.agent, chat_id: r.chatId });
}
