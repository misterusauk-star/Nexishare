import { guardRequest } from "@/lib/host-guard";
import { json, preflight } from "@/lib/mcp-http";
import { exchangeCode } from "@/lib/services/oauth";
import { rateLimit } from "@/lib/ratelimit";
import { fromHeaders } from "@/lib/request";
import { ipHash } from "@/lib/crypto";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** Authorization code + PKCE for an access token. The token is an API key the person can disconnect at any time. */
export async function POST(req: Request) {
  const blocked = await guardRequest(req);
  if (blocked) return blocked;
  if (!(await rateLimit(`oauth:token:${ipHash(fromHeaders(req.headers).ip)}`, 60, 600))) return json({ error: "temporarily_unavailable" }, 429);
  let p: Record<string, string> = {};
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) p = Object.fromEntries(Object.entries((await req.json()) as Record<string, unknown>).map(([k, v]) => [k, String(v ?? "")]));
    else p = Object.fromEntries([...(await req.formData()).entries()].map(([k, v]) => [k, String(v)]));
  } catch {
    return json({ error: "invalid_request" }, 400);
  }
  if (p.grant_type !== "authorization_code") return json({ error: "unsupported_grant_type" }, 400);
  if (!p.code || !p.client_id || !p.redirect_uri || !p.code_verifier) return json({ error: "invalid_request" }, 400);
  const r = await exchangeCode({ code: p.code, clientId: p.client_id, redirectUri: p.redirect_uri, verifier: p.code_verifier });
  if (!r.ok) return json({ error: r.error }, 400);
  return json({ access_token: r.accessToken, token_type: "Bearer", scope: "mcp" });
}
