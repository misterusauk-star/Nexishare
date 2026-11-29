import { getDomainState } from "@/lib/domains";
import { guardRequest } from "@/lib/host-guard";
import { json, preflight } from "@/lib/mcp-http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** RFC 8414 metadata. Sign-in and consent happen on the main domain (where the session cookie lives); the app then talks to the MCP domain. */
export async function GET(req: Request) {
  const blocked = await guardRequest(req);
  if (blocked) return blocked;
  const st = await getDomainState();
  return json({
    issuer: st.mcpUrl,
    authorization_endpoint: `${st.appUrl}/oauth/authorize`,
    token_endpoint: `${st.mcpUrl}/oauth/token`,
    registration_endpoint: `${st.mcpUrl}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
  });
}
