import { NextResponse } from "next/server";
import { authApi } from "@/lib/api";
import { getBrand } from "@/lib/brand";
import { getDomainState } from "@/lib/domains";
import { guardApi } from "@/lib/host-guard";
import { buildTools, handleRpc, type RpcRequest, type RpcResponse } from "@/lib/mcp.ts";
import { callApi } from "@/lib/mcp-dispatch";
import { CORS, json, preflight } from "@/lib/mcp-http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

const tools = buildTools();

/** MCP over Streamable HTTP (JSON responses). Signed in with an API key or an OAuth token (which is an API key). */
export async function POST(req: Request) {
  // guardApi reads the path from the x-ob-path header, which is /mcp even when the call came to the bare domain (see middleware).
  const blocked = await guardApi();
  if (blocked) return blocked;
  const st = await getDomainState();
  const a = await authApi(req, { outer: true });
  if ("res" in a) {
    const status = a.res.status;
    const body = await a.res.text();
    const headers: Record<string, string> = { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" };
    if (status === 401) headers["WWW-Authenticate"] = `Bearer resource_metadata="${st.mcpUrl}/.well-known/oauth-protected-resource"`;
    const retry = a.res.headers.get("retry-after");
    if (retry) headers["Retry-After"] = retry;
    return new NextResponse(body, { status, headers });
  }
  const raw = await req.text();
  if (raw.length > 1_000_000) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large." } }, 413);
  let msg: unknown;
  try { msg = JSON.parse(raw); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error." } }, 400); }
  const b = await getBrand();
  const authorization = req.headers.get("authorization") ?? "";
  const origin = new URL(req.url).origin;
  const ctx = {
    tools,
    serverName: b.name,
    serverVersion: "1.0.0",
    instructions: `Tools for the ${b.name} account of the signed-in person: short links, click stats, the bio page and its blocks. Each tool maps to one REST API endpoint and follows the same limits and permissions. Ask before deleting or restoring anything.`,
    call: (plan: Parameters<typeof callApi>[0]) => callApi(plan, authorization, req.headers, origin),
  };
  const batch = Array.isArray(msg);
  const list = (batch ? msg : [msg]) as RpcRequest[];
  if (!list.length || list.length > 20) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Send one message, or a batch of up to 20." } }, 400);
  const out: RpcResponse[] = [];
  for (const m of list) {
    const r = m && typeof m === "object" ? await handleRpc(m, ctx) : { jsonrpc: "2.0" as const, id: null, error: { code: -32600, message: "Invalid request." } };
    if (r) out.push(r);
  }
  if (!out.length) return new NextResponse(null, { status: 202, headers: CORS });
  return json(batch ? out : out[0]);
}

/** No server-initiated stream: clients that try GET are told so and fall back to POST only. */
export async function GET() {
  return new NextResponse("This MCP server answers POST requests only.", { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
}
export const DELETE = GET;
