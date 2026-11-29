import { guardRequest } from "@/lib/host-guard";
import { json, preflight } from "@/lib/mcp-http";
import { parseRegistration } from "@/lib/oauth-rules.ts";
import { createClient } from "@/lib/services/oauth";
import { rateLimit } from "@/lib/ratelimit";
import { fromHeaders } from "@/lib/request";
import { ipHash } from "@/lib/crypto";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** Dynamic client registration (RFC 7591): an AI app registers its name and redirect addresses, as a public client. */
export async function POST(req: Request) {
  const blocked = await guardRequest(req);
  if (blocked) return blocked;
  if (!(await rateLimit(`oauth:register:${ipHash(fromHeaders(req.headers).ip)}`, 20, 3600))) return json({ error: "temporarily_unavailable" }, 429);
  const body = await req.json().catch(() => null);
  const r = parseRegistration(body);
  if (!r.ok) return json({ error: r.error }, 400);
  const clientId = await createClient(r.value.name, r.value.redirectUris);
  return json({
    client_id: clientId, client_name: r.value.name, redirect_uris: r.value.redirectUris,
    token_endpoint_auth_method: "none", grant_types: ["authorization_code"], response_types: ["code"],
  }, 201);
}
